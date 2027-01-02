# Orbiflow: the state of jerk, daily

Orbiflow (the Fenchel–Nielsen page until Fri 11 Dec 2026, when it moved to a repository of its own) is measured here
twice a day.

- **At night** a lab plays his views at ×4 and reads the page's own meters for ghosts and jerk. It runs headless on the
  mini every night. Once he has allowed it, it also runs on his laptop's own screen and on the Pixel 9 while he sleeps.
- **In the morning** it reads the telemetry of his real use on his own devices and his voice notes about the page (the
  ground truth). It scores his five main devices against their targets, and shows:
  - what his notes found that the instruments missed;
  - the fixes waiting for his look;
  - the builds his devices ran;
  - main's health;
  - the night's lab.

  It writes that as a page and a queue of fix prompts ready to paste, and publishes the page as a private spacesheep
  space.

He asked for it on Fri 11 Dec 2026: *"some kind of dashboard which says how good things look for main devices … M5
laptop (this is the absolute top hardware, so things should always run without any skips there). But also M4 mini, M4
ipad and Pixel 10 and Pixel 9 … The voice notes are the golden gate, ground truth."*

He renamed it that afternoon: *"I'm renaming everything Orbiflow, so rename it from Fenchel–Nielsen to Orbiflow, and
make sure it's included in the new Orbiflow repo."* So it lives in Orbiflow's repository, at `tools/jerk-daily`.

His voice note of 16:12 that day asked for the night. He wants his latest Orbiflow tested overnight on every device the
lab can reach, which he keeps on their chargers. He wants every ghost looked at, so that Play at 4x shows no ghosting
and no jerk. His words are in the repository's `REQUESTS.md`, under "16:12, spoken".

DESIGN-v2, DESIGN-v3 and `findings/*.md`, cited in the code and in `CONTRACT.md`, are the build briefs and studies,
kept outside this repository because they hold serials and host names; what a reader needs from them is said here.

The pages under test are config, not code (`config.json` → `app.pages`). Orbiflow is the headline page. The old page
it came from was frozen that evening, but it is still open, and it reports to the same telemetry. Every episode belongs
to one page (`lib/pages.mjs`), by the first of these rules that applies:

1. the collector's `page` says `orbiflow`;
2. the app is `orbiflow`;
3. the build is a commit of a page's repository (read-only `git cat-file`);
4. the space it came from (`spaceOrigin`);
5. the time: before Orbiflow's first commit, the old page;
6. otherwise unknown. An unknown episode counts in neither score, and the page shows it.

The collector's `page: 'cut'` is not trusted. On GitHub Pages it cannot tell Orbiflow's first builds, which still sent
app `cut`, from the old page.

`app.split` says how the two pages are scored:
- `"page"` (the default): Orbiflow is scored in the headline and the tiles. The old page gets a smaller row of its own
  under a device's tile while that device used it in the last 7 days.
- `"one"`: every episode of both is scored as Orbiflow.

The apps counted are always the union of the pages' `apps`. Every link the page and the fix queue write is built from
the page's own `pageUrl` and `spaceUrl`, never from an episode's own address. So an Orbiflow episode links to Orbiflow.

## Typed reports

When recording a visual or motion problem he typed, use its existing
entry in `REQUESTS.md`. Keep the quote on one line. The following example
shows the format with an invented recording.

```md
## Tue 15 Dec 2026 · n-1215-113958-1 · Bright edges

<!-- orbiflow-report visual 2026-12-15T11:39:58-08:00 3 abcdef1 -->
> I see bright fringes when I zoom into Jets.
```

Use `visual` for a picture or control and `jerk` for motion. Use the
observation time in Pacific time with its UTC offset. The ID is
`n-MMDD-HHMMSS-1`. Increase the final number for another typed report in
the same second. Voice clip IDs remain separate. For an unknown
recording, end the marker just after the time, omitting both the episode
number and the build. Never infer a match from an adjacent visit.

The daily reader takes only these marked quotes from the main branch.
Keep the feedback suitable for the public repository. Leave out private
context, device identifiers and attachment paths. Use no marker for a
feature request or a duplicate of a spoken report.

The page step for the last complete day checks the same main-branch
snapshot for new typed reports and reads the merged voice channel through
the time of the run. It reads pinned recordings from the local store.
The live copy shows these reports
above the ranked queue. The archived copy, scores, history and stored notes
stay intact. No new poll runs between updates. The ordinary daily run
scores the same entries when their day closes. Each report keeps its
linked change after that cutoff, even when there is no verified visit.
When a unique, verified pin also passes the daily coverage checks, show
that recording's measurements, missing checks and CPU pressure beside
the report. A saved address or an unfocused inspection link cannot supply
a reading. Keep detector judgements out of this interim list.
For a report that says one region is sharp and another fuzzy, check the
blur meter. A relative comparison alone gives no absolute blur verdict.

Spoken reports in this list need a visual or motion problem under the daily
coverage rules. A report can supply its own page cue or name a distinctive
orbifold immediately after a page note. An explicit correction of the chart
or confirmation of the same surface in the next clip also counts. Weaker
clues wait for the daily review. While a spoken report is pending,
show its time, masked words and checks to make. The daily join matches
episodes once the day's telemetry is available. A nearby typed report
cannot lend its episode to a voice note, even in the same second. If a
reader fails, retain the other reports and show an incomplete-data notice.

For an interim update use `reportsAfterCutoff` with the last completed
date, main's REQUESTS text, the current time in milliseconds and a reader
for the pinned episodes. To include speech, supply a `loadVoice` function
that calls `readNotes({ date, config, throughMs })` with the date and time
it receives. The episode reader supplies slim user episodes annotated
for attendance and page. To refresh an already published inspection list,
replace only the part produced by `recentSection` in the current private
version. Retain the ranked fixes and all other sections, including later
evidence that may be absent from the original embedded summary. Check
existing links, private values and parent version before publication.

If a typed report received its ID after the fix shipped, credit the
original change on a line of its own in the follow-up commit message.
Use `Answers: n-MMDD-HHMMSS-1 fixed in <sha>` with the report's actual
ID and the original full commit hash. For an interim page, the matching
`recheckQueue` item can be supplied as `recheck` on a recent report.
The link credits the change even while there is no later measurement.
A verified explicit attribution takes precedence over an earlier citation
that introduced the meter. The full citation list remains chronological.
A change can be linked without a recording. A saved view link identifies
what to inspect and supplies no evidence about what was displayed.
An unfocused screenshot of zoomed Jets may identify a view to revisit.
Only a focused return at the same camera, zoom, appearance and color
settings on the same device and browser qualifies for that check.

## What runs when

Three launchd jobs on the Intel start everything (see "The schedule" below). All times are Pacific. The Intel only
orchestrates: HTTP, JSON, ssh and read-only git. It never runs a browser.

| when | what | where |
|---|---|---|
| 00:20 | `run.mjs --mini-lab`: the store, telemetry, builds, notes and cells of his day, so that the afternoon's notes become cells, then the lab on the mini (52 minutes at most) | the Intel; the lab on the mini over ssh |
| 01:15, 01:45 … 04:45 | `run.mjs --night`: eight device rounds. Each round tries every device not yet run tonight, one after another, when everything below lets it. By default those are the laptop and the Pixel 9 | the Intel; the laptop's own screen over ssh; the Pixel 9 through the laptop's adb |
| 06:05 | `run.mjs`: every step for his day, then the score, the page and the publish. It reads the night's files and runs nothing on a device | the Intel |
| on demand, only on his word | `run.mjs --now --device <key> [--hash '<address>'] [--attended]`: one device, now. Every gate holds, and so do the signs of him (a hand action on any of his devices in the last 15 minutes refuses it); outside 01:00 to 05:30 it needs `--attended`, which says he is there. The run does not count toward the night | as at night |

Two things are needed before any device runs at all: **his approval of the lab's commit**, and **an attended first
run on each device**. Both are described under "What needs his word". Until then the night is the mini's lab, and the
morning is the page.

The night's key is the local date of the run's time plus 12 hours, which is the date of the morning after. So 00:20,
01:15 and 04:45 are one night, and its files are under `nights/<key>/`.

### The mini, at 00:20

`lib/lab/mini.mjs` copies `lab/mini-lab.sh`, `lab/mini-result.mjs`, `lab/play4x.mjs` and the night's cells to the mini
and runs the lab there over ssh.

- **Gates.**
  - One run at a time.
  - At least 5 GB free, or nothing runs.
  - A load average above 8 is waited out for up to 15 minutes; then the lab runs anyway, and says so.
- **The page.** It uses a clone of its own, `~/work/orbiflow-jerk-daily/orbiflow`, cloned from GitHub the first time.
  Each night it is fetched and checked out detached at `origin/main`. It is never another session's clone: a work
  folder under `~/git` is refused, and so is a clone whose origin is not Orbiflow's. There is no build: the committed
  `docs/index.html` is the stamped page that GitHub Pages serves. Nothing is installed: Playwright is the codex
  runtime's, and Chrome is the system's.
- **The steps**, in this order of priority, each within what is left of 45 minutes:
  1. `tools/clocks-sweep.mjs` as it is (its 27 cases, eight of them under Play), and Play at ×4 (`lab/play4x.mjs`).
     play4x takes the views his notes named first, then his most used of the week, then the rotation.
  2. `tools/perf/stepped-cost.mjs` on the traces, 3 repeats, at the laptop's size from `tools/lib/devices.mjs`. A trace
     whose pane has not its picture, or shows another one than the trace says, has no number, and its row says why. (From
     the night of 25 Dec to that of 27 Dec 2026 it timed an empty pane, 0.1 ms for 8 to 10.)
  3. The page's own meters: `tools/meter-net.mjs --night`, as many of the net's views (some 330) as 7 minutes are for,
     about 40, each night from another place of the list. Every count has to be nought where nothing is wrong, and four
     planted faults have to be told. What is told and left for now stands with its reason in `KNOWN`
     (`tools/lib/meter-net.mjs`), and is not among the new failures of the morning page.
  4. Main's health: the browser checks through `tools/ratchet.mjs --jobs 4`, which names the failures that
     `test/check-baseline.json` does not. All of them take an hour and more, so a night takes those whose turn is the
     longest ago, as many as its 25 minutes are for, in batches that are judged one by one
     (`tools/lib/night-checks.mjs`). All have had a turn after about three nights. What each section said at its last turn
     is kept in `~/work/orbiflow-jerk-daily/health.json` on the mini, and with a new failure stand the night and the commit
     at which it was last seen to hold. A batch that does not end is stopped, and its
     sections come first the next night and in smaller ones, until the one that never ends is alone and named. It does
     not start with the load over 8. (On the 13 nights from 15 to 27 Dec 2026 one run of them all was stopped before its
     end, and nothing was judged.)
- **The rotation** covers every print of `orbiflow.state().prints` within a week, in every chart of its kind. The prints
  come from the running page. The charts come from the page's own lists (`src/chart.js`, `src/sphere-chart.js`,
  `src/euclid-chart.js`). One surface of each kind a night comes from `data/famous-orbifolds.json`, turned by the night.
  It takes `ceil(prints / 7)` prints a night: 2 of 14 on Fri 11 Dec 2026, so 22 cases. A longer list widens the slice
  by itself. The code holds no list of prints or charts.
  - A print the surface does not offer after a fresh load is *not offered*.
  - A print the page swaps for another is *replaced by the page*.
  - A case that cannot be taken otherwise fails, with the reason.
- **What it measures.** Each case reads 150 frames:
  - the ghosts the page's top line counts;
  - the meter's record beside them: moving frames, the shutter's share of them, and the step and grade of the worst
    ghost;
  - the pops;
  - the cost of a frame (`orbiflow.perf.summary`).

  Headless Chrome counts no skip that means anything, but a ghost depends on the step per frame, not on skips. A case
  fails on more than 2 ghosts or any pop, as clocks-sweep's Play cases do.
- **Afterwards.** The result is one JSON file, `nights/<key>/lab-mini.json` on the Intel. Temporary files, browser
  profiles included, go to a `/tmp/jd-lab.*` folder that is removed at the end.
- **Once a night.** A second `--mini-lab` for a night the mini has measured keeps that result ("mini measured already
  for the night of …: kept") and runs nothing.
- **A smaller run** for a test: `lab.mini.steps` names the steps, `lab.mini.play4x.maxCells` and `maxCases` cap the
  cells, `lab.mini.play4x.rotation: false` leaves the rotation out, and `lab.mini.clocksOnly` passes clocks-sweep's
  `--only` (a part of a case's name or hash, plain words only). Give them in a copy of `config.json` with `--config`.

### The devices, 01:15 to 04:45

`lib/night.mjs` holds the rules and `run.mjs --night` applies them. Each refusal is in words, and a refused gate is not
a run: a later round tries the device again. Each device runs at most once a night. The first rule that refuses is the
one the page says. They are read in this order:

1. The device code is the commit he approved (`labApproved` in his private file).
2. Its first run was attended (`attended/<device>.json`).
3. No hold was written for his day (`days/<day>/lab-<device>.json` with `held`).
4. Its whole run ends by 05:30. A device starts only if now plus its 25-minute limit is no later than 05:30, checked at
   that device's own start. So no device starts after 05:05.
5. The night's device time fits. Each device counts at its cap plus 2 minutes, the longest its runner can hold it: the
   laptop 12 + 2, a phone 6 + 2, and 30 minutes in all.
6. The lab's own tests passed tonight. Before the night's first device round, `test/android.test.mjs`,
   `test/lab.test.mjs` and `test/night.test.mjs` run once, on the Intel (`nights/<key>/selftest.json`).
7. The store reaches the last 15 minutes. A round that can start a device syncs it first when its last sync is 25
   minutes old (`lab.night.syncEveryMin`): once a round at most, and through the store's own check of the read budget.
8. No sign of him (below).

Then come the device's own gates and its run (`lib/lab/index.mjs` `runLab`). `lib/lab/devices.mjs` checks three of
these again itself, before its gates: the run names its mode (the night's or on demand), the `STOP` file, and the
approved commit. So a device run has two callers, `--night` and `--now --device`; any other call is refused: "a
device run is the night's (--night) or on demand (--now --device): no other caller starts one".

**The first sign of him ends the night for every device.** That means any of these:
- a touch, a key, a wake, an unlock, a lock, the lid, the charger pulled, or another app in front;
- media playing;
- an episode with a hand action, from any of his devices, since the night's first device start.

The run stops and writes `stoppedBy: 'you'`, and no later round that night starts any device.

**Not signs of him:**
- **Another tool driving a device:** an `adb … install`, or a busy rule in `ps`. It writes `stoppedBy: 'another-tool'`
  and ends that device's night only. The other devices go on.
- **An episode with no hand action.** It refuses its own device only: "an Orbiflow page is open and sending on …".
  A page left open keeps sending, and that device is then refused all night.
- **The lab's own echo:** an episode from the device the lab ran on, with no hand action, inside that run's window
  plus 1 minute. It is ignored.

**One run at a time.** Every job takes the data root's `run.lock`. A round that finds it held logs "the previous run
still holds the lock" and exits 0. That refuses no device and writes nothing under `nights/`.

**Outside 01:00 to 05:30** `--night` refuses. launchd runs a missed job when the Mac wakes, so without this an Intel
that slept through 01:15 could start a device round in his morning.

**A laptop at rest is left alone.** When a round finds the laptop's display asleep, the laptop is not asked again that
night. When the laptop does not answer at all (its lid shut, say), no device is, since the phones are reached through
it. Each ssh connection could wake it (*Wake for network access*).

### Each device

Every gate fails closed: an answer that cannot be read means no. The lab changes no setting on any device; it only reads
them. `labs.<device>` in the private file is `"night"`, `"on-demand"` or `"off"`. The defaults, in code, are the laptop
and the Pixel 9 at night, the Pixel 10 on demand, and the iPad off.

- **The M5 laptop** (`lib/lab/devices.mjs`, `lab/m5-run.mjs`). It runs only when all of these hold:
  - the keyboard and mouse have been idle for 15 minutes;
  - the screen is unlocked, with someone logged in at it;
  - it is on AC power;
  - the lid is open;
  - a display is awake;
  - no screen is shared, and no screen saver or VNC is on;
  - nothing is playing (no `coreaudiod` audio assertion);
  - nothing but a `caffeinate` holds the display awake;
  - no episode came from the laptop in the last 15 minutes;
  - no other automation is using it (the busy gate).

  `m5-run.mjs` reads all of this again on the spot. It refuses on a machine that is not the laptop. It opens his Google
  Chrome with a fresh temporary profile, in a headed window at his size, on `origin/main`'s page served on 127.0.0.1.
  It holds at most 6 cells, each Play at ×4 for 20 s, within 12 minutes; the attended first run is smaller. It reads the
  machine every 2 s, and stops at a touch, a lock, the lid, the charger pulled, a display or audio assertion, or a
  screen-sharing session (he may be watching); a display gone to sleep stops it too, as no sign of him. Each run has a folder of its own on the laptop (`<day>/m5-<run>`,
  refused when it is there already), which it deletes at the end. It records the version of the Playwright it ran:
  the laptop's Codex runtime, which updates itself outside the approved commit.
- **The Pixel 9** (`lab/android-run.mjs`, v2's `pixel9-run.mjs`). It runs only when all of these hold:
  - adb's server is already running on the laptop: the lab never starts it, since a server it started would connect
    the phones paired for wireless debugging;
  - it is attached to the laptop's adb (`adb -s <serial>`), unlocked (one `deviceLocked=0` line) and awake;
  - it is on the charger, with *Stay awake* on;
  - its last touch was 10 or more minutes ago;
  - Chrome is in front;
  - nothing is playing (no media session playing, no audio player started);
  - no episode came from it in the last 15 minutes;
  - nothing else is using it: no adb forward or reverse entry, no other run in `ps`, no `adb … install` on the laptop.

  It runs `tools/sync-android.mjs` from the approved commit, patched at run time: its wakes and its Chrome launch are
  removed, its look at the phones on the laptop becomes a read-only check of the run's own serial (main's newer
  readiness check through `tools/perf/bench-android.mjs` included), every tab goes into a browser context of the
  run's own, and a check that the page's telemetry is off comes first. The patched suite, and any file it still
  imports, is refused when it holds anything a run must not do. For each cell (at most 3) it runs `--do watch`, with
  `rate=4&play=1` in the address, for 20 s. **It only watches**: no touch, no swipe, no input event of any kind; the
  patch turns the suite's touch and swipe calls into an error. The phone's copy of the page has the collector's address
  taken out, and a copy that still names it is refused: unlike the laptop, the phone has no block on the collector's
  route. The phone is read every 2 s: sleep, lock, the app in front, the battery, media, `ps` and adb's lists. A touch
  or key (`getevent`) stops the run. Afterwards the tabs, the context and the run's own three adb entries (two
  forwards, one reverse) are removed; an entry another tool added meanwhile is left alone, and named in the result.
  If the phone's Chrome stops answering, a last-resort timer at the cap plus 1 minute removes those three entries and
  the run's folder, and ends the run. When the phone's Chrome makes no browser context of its own, the run refuses,
  unless he approved his own profile for it (`approvals.pixel9OwnProfile`).
- **The Pixel 10.** On demand only, unless he writes `labs.pixel10: "night"` in the private file. It is his main phone.
  It has the same gates and run as the Pixel 9, through `devices.pixel10.adbSerial`. With no serial in the private
  file, it is refused.
- **The iPad.** Off; the code refuses `"night"` for it. No lock check that fails closed exists yet, and a run would
  have to open a browser on it. His iPad use is still scored from the telemetry.
- **The M4 mini.** Its lab runs at 00:20 (above). It has no display at 60 Hz, so it gives the cost of a frame and the
  ghosts, and no skips.

### The page under test, with its telemetry off

- **What is tested:** `git show origin/main:docs/index.html` and `docs/orbiflow-coi-sw.js`, the built and stamped pair
  that GitHub Pages serves. There is no build anywhere. The build id is the stamp inside the page, and the lab records
  it with the fetched head.
- **Where:** on 127.0.0.1 only. On the laptop it is m5-run's own server. On the phones, sync-android serves it on the
  laptop and `adb reverse` maps the phone's 127.0.0.1 to it. On the mini, play4x and clocks-sweep serve it. Never a live
  origin, never a LAN address, and never `skiplog`, `device`, `sync`, `repro`, `api` or `coi` in an address.
- **Telemetry off.** 127.0.0.1 is not a host the page reports from by itself, and every context starts empty. Before
  measuring, every case checks that `orbiflow.skipLog.getEndpoint()` is empty and then pauses the log. A case where it
  is not empty is dropped: "telemetry was on: not measured". In every Playwright context (the laptop, the mini) the
  collector's ingest path is answered inside the browser, and one post drops the case.
- **The leak check at 06:05** (`lib/score.mjs` `leakCheck`, run by the daily lab step). It reads the store from the
  night's first lab start to 06:00 that morning, or as far as the store reaches.
  - An episode whose host is neither GitHub Pages nor spacesheep is a leak, and is listed in red.
  - An episode from GitHub Pages or spacesheep, from a device inside its own run's window, is his own tab. It is
    listed, and is not a leak.
  - Otherwise the page says "Lab copies sent nothing tonight". When no lab copy ran, it says nothing could leak. When
    there was no night, or the store does not reach its first start, it says the check was not made.
  - The answer is kept in `days/<date>/leak.json`.

## What needs his word

None of these is an agent's to settle. A session passes `--yes` or `--attended`, or changes `labs`, only when his own
message says so.

- **The lab's commit.** `node tools/jerk-daily/run.mjs --approve-lab` prints the device code's diff, from the approved
  commit (or from nothing) to `origin/main` as last fetched, and writes nothing. It ends with the command that approves
  exactly that commit, `--approve-lab --yes --sha <sha>`, which writes the sha into the private file as `labApproved`.
  Only he gives that word.
  - The device code is `DEVICE_PATHSPEC` in `lib/lab/approval.mjs`: `tools/jerk-daily` apart from `test/`,
    `fixtures/`, this README, `CONTRACT.md` and the mini's own lab files (`lab/mini-lab.sh`, `lab/mini-result.mjs`,
    `lab/play4x.mjs`), plus `tools/sync-android.mjs` and the files it imports, and the page's files a device run loads
    into its own process: `tools/lib/devices.mjs`, `src/signature.js`, `src/kinds.js`, `src/region-ppt.js`,
    `src/uhp-fold.js`, `src/release-turn.js`, `src/ring-wrap.js` and `src/unfold-seams.js`. `test/night.test.mjs` fails
    when a device run loads a file outside that list.
  - Before any device run, the code checks that this code is the approved commit's. Otherwise every device is refused:
    "the device code differs from the approved commit".
  - So a push to main changes nothing on his devices until he approves again. The night's job checks out the approved
    commit itself. The page says when main's device code has moved on since then.
- **The attended first run on each device.** It is `node tools/jerk-daily/run.mjs --now --device <key> --attended`, at
  smoke size, with him there. He leaves the device untouched for its idle time: 15 minutes on the laptop, 10 on a
  phone. A passing run writes `attended/<device>.json`. Until it exists, night rounds refuse the device with "not yet
  tried with you there", and an on-demand run needs `--attended`.
- **The laptop at night.** It needs the lid open on the charger, and *Turn display off on power adapter when inactive:
  Never*. That means an unlocked laptop all night. Otherwise it skips the night, and so does the Pixel 9, which is
  reached through the laptop.
- **Something playing on the laptop.** If `coreaudiod` holds an audio assertion most of the time, the laptop is refused
  every night. The page names what the assertion was made for.
- **The Pixel 10 at night:** `labs.pixel10: "night"`, its serial in the private file, its attended first run.
- **The iPad:** *Auto-Lock: Never*, unlocked on its charger, and his OK for a run to open a browser on it. Without both,
  and without a lock check that fails closed, there is no iPad lab.
- **The Pixel 9's own profile** (`approvals.pixel9OwnProfile`), if its Chrome cannot make a browser context for the run.
  If he allows it, the run's tabs open in his own Chrome profile, and the run's local address stays in his Chrome's
  history.
- **The ghost targets** (`devices[].ghostTarget` in `config.json`, not set there yet, so `lib/score.mjs`
  `GHOST_TARGETS` gives them). Provisional: on the laptop 0 ghost frames in 1,000 for green and 2 for red; on every
  other device 5 and 20.
- **The two iPad ids in the repository's history.** The tree holds none since Sat 12 Dec 2026 (two bench tools had
  them; `KNOWN_LEAKS` in `lib/publish.mjs` is empty now, so the scan excuses nothing). The commits before that day still
  hold them, here and in `animated-groups-fable`: rewriting a public history, or leaving it.

## How he stops it

- **Everything, until he removes it:** `touch ~/drive.unsynced/artifacts/orbiflow-jerk-daily/STOP`. Every job logs
  "stopped by the STOP file" and runs nothing, and no device starts after it, even within a round. A device run
  already going is stopped within about 10 s: while its ssh is open the Intel reads the file every 10 s, then ends the
  runner on the laptop, which cleans up as at any stop.
- **The devices only, until he approves a commit again:** remove `labApproved` from `~/.config/jerk-daily.json`.
- **One device:** `labs.<device>: "off"` in `~/.config/jerk-daily.json`.
- **One job:** `launchctl bootout gui/$(id -u)/com.yaroslavvb.orbiflow-jerk-daily-night` (or `-mini`, or the daily
  job's label, which has no suffix).
- **All of the jobs:** `bash ~/git/orbiflow-jerk-daily/tools/jerk-daily/launchd/uninstall.sh`. It leaves the jobs'
  clone and the data in place.
- **The mini's lab only:** `config.json` → `lab.nightly: false`.
- **One device for one day** (another session is testing it): write `days/<date>/lab-<device>.json` as
  `{"target": "m5", "reached": false, "why": "held: …", "held": {"by": "…"}}`. The night leaves the device alone until
  03:00 after that day, and the page shows the why.

A run already going stops at the first sign of him: the watchers on the laptop and the phones read every 2 s.

## How to read the page

The headline at the top is the day in one line, for example
`M5 4.5 (target 0) · iPad 6.5 · Pixel 10 65.8 · Pixel 9 5.8 · 38 fixes wait for your look · main 96 failing`
(Fri 11 Dec 2026, at 16:01). Once the mini's ratchet has judged a night, main's part carries its new failures too:
`main 96 failing, 2 new`. Then, in this order:

- **Devices**, one tile per device. Each tile gives:
  - the verdict, as a word and a colour (rules below);
  - the **rate**: counted skips per 1000 frames in the episodes he was there for that day, against the device's target;
  - the **ghosts** beside it: ghost frames per 1000 frames in his attended use of Orbiflow over the last 7 days, against
    `ghostTarget`, with the worst grade. The telemetry keeps no ghost count of an episode's own: the page's top line
    shows the meter's running count ("178 ghosts"), so each episode's ghosts are its count less the one before it in
    the same session of the page (`lib/notes.mjs` `withGhosts`; a drop is a reset). Kept in `days/<date>/ghosts.json`;
  - the trend against the median of the 7 days before;
  - the night: what ran, or the first gate that refused it in every round, in words, then what he could set. A run he
    asked for (`--now`) fills the gap when the night has nothing, and says "on demand";
  - the build lag, and when the device was last seen.

  What the rate counts:
  - *Attended* means an episode with a hand action (a drag, a wheel, a pinch, a key, a slider …) or one ending less than a
    minute after such an episode in the same session of the page. The tile reports the worst sharpness grade
    per attended episode with frames, leaving episodes without grades out of the denominator. A device left playing on its own is *unattended*. Its skips are shown
    apart and never scored: a Pixel left playing all afternoon would otherwise set the Pixel's number.
  - Each device's skips are counted one way, its majority *basis*: handed over to the compositor, or shown on the
    screen, as the page reports for that device. The tile says which.
  - **Hosts.** When both GitHub Pages and the spacesheep copy drew at least 600 attended frames that day
    (`config.hostSplit.minFrames`), the tile shows them side by side. When spacesheep's rate is the higher one, it
    links the study of why the framed copy skips more (`hostSplit.study` in the private file: the study's space is
    private). The score stays the rate over both hosts. The two hosts often ran different builds the same day, so the
    tile also says whether they ran the same build, and compares that build alone when one build drew 600 attended
    frames on each.
- **Visual warnings.** One list keeps the original recordings with zero skips and pops.
  A second list covers recordings with either counter positive. A disappearing figure
  can itself trigger a pop, even if only the pop kind survives. Both lists use attended,
  visible recordings from the day, excluding automation, local builds and sleep.
  A skip later excluded from the rate still counts as a recorded skip here.
  Choose a device or a CPU pressure range to count distinct episodes with warnings.
  An unknown peak stays separate. High pressure cannot tell us which app caused it.
  **Page hidden or closed** lists active visits that ended on a tab switch or
  navigation separately. The page can save earlier measurements at this point.
  The final samples can also include effects of the switch. The raw skip count
  includes any skips marked as excluded at exit. These visits require direct
  interaction and at least one drawn frame.
  Each recording counts once in the headline and has an inspector link under each matching
  check. Each list also keeps measurements with no corresponding alert, including a blank
  probe, a peak ghosting score of at least 0.4, a soft or blurry grade, missing generator
  marks, or a surface or cut warning. Uneven movement during a drag, wheel gesture,
  zoom or animation appears under detector alerts even when the draw clock is regular.
  A turn of at least 45° as a drag starts coasting or a wheel filter enters its tail
  also appears here. Read the projected camera direction and distance at the center
  or near the rim. A wheel tail cannot tell when someone lifted their fingers.
  Reports that also mention motion blur keep a separate ghosting check. The angle
  can provide partial evidence even on a visit without skips or ghosts.
  For a moving gap at the disc rim, compare the gap in CSS pixels with the resting
  reference from that same warning. The percentage describes the sampled arcs near the
  top and bottom. The rest of the circumference and a jagged outline remain unchecked.
  Fullscreen can supply a reading when the recording identifies the visible Pattern pane.
  A separate timing section shows pending skip counter updates, updates completed in
  a later episode and waits of at least 250 ms completed within one episode.
  View switches appear at 150 ms from the switch to the next draw check.
  The longest stall of at least 250 ms can come from the frame clock, drawing
  work or presentation. The two measurements can overlap. Neither establishes
  what the screen displayed.
  For a hole at infinity on the Riemann sphere, compare the color range at
  the pole with the surrounding pattern. A flat center can be part of
  the print. Inspect one suspicious sample and flag repeated losses of
  detail. Check separately whether a finite set of lines stops short of
  infinity. Reopen the same print and globe rotation at the same zoom and
  viewport. Missing samples leave the pole unmeasured.
  For missing Unfold seams, check whether the renderer submitted every
  expected stroke. Then inspect contrast at the sampled sites. Weak contrast
  alone can mean occlusion. No samples leave contrast unknown. If the report
  describes the finished sheet, use the finished Unfold view. The click
  that opened it can show an earlier stage. Revisit the same print, camera,
  viewport and slider position and compare the stage that was actually drawn.
  For Jets and Fluid on a conformal ring, check whether the copies around
  one turn complete the Time + Color repeat. Separately, inspect the color
  across the join at six o’clock. Repeated steps before bloom merit a
  visual check. Dark or missing samples leave that question open. Revisit
  the recorded address at the same zoom and viewport to compare.
  In Jets, measured repeats can survive a shortened alert list. Look for
  four to seven identical pairs in a changing burst of nine samples. A
  completely still burst alone gives no such evidence.
  Wheel and trackpad waits of at least 50 ms (three frame periods at 60 Hz)
  also appear here. Each pane lists pan and zoom separately. In a report,
  read the time until the browser delivered the input alongside the remaining
  time until the page submitted the camera change. Older traces may lack
  the event timestamps needed to explain a gap between callbacks. A gap
  alone does not count as a delay. These readings cannot tell when the
  screen changed or whether the computer was overloaded.
  A late canvas update can still finish with the correct total. The time it reached
  the screen remains unknown. Other groups show held or co-presented pairs,
  long gaps in presentation timestamps and unusual rounded
  intervals from the older timing grid. The grid cannot date an event. Late timers,
  pressure alone and missing timestamps do not qualify. A sample cannot establish
  what was on the display between readings.
  A late WebKit start can overlap a counted skip. Never add them.
  From the build of Fri 1 Jan 2027 on, a picture of an iPad, an iPhone or Safari is late where it
  missed its refresh, and no longer from a third of its time on. Their skips fall on that day by the
  rule alone. This page does not know it, and calls them better.
  The frame clock lists retained runs, the longest counted gap and any
  corresponding draw and callback timing. During a recording with several
  actions these clocks cover the whole recording. The longest browser
  hold comes from the browser's measured maximum. A missing timestamp
  is a gap in coverage and cannot establish a hold.
- **Play at 4x**, last night's lab.
  - Its rows are the cells: the views his notes named first, with the note's time; then his most used; then the
    rotation's prints × charts. Two notes on one cell (two views of the same class, print, chart and pace) keep a
    row each; a device's two addresses of one cell (its plain one and his own) are added together.
  - Its columns are the laptop, the Pixel 9, the Pixel 10 and the mini (headless).
  - Each cell shows ghost frames out of frames, pops, skips (devices only), the shutter's share and the cost of a frame.
  - A device that was not reached shows its gate's words.
  - Below the panel, Clocks shows which action failed. Open a case to compare fast drag, slow drag and Play.
    A case named for Play can fail during a drag. The report keeps up to 40 examples of 400 characters each,
    starting with the failed check. Counts include failures beyond that limit. A timeout keeps measured failures.
    An empty or incomplete sweep earns no pass. An older clipped line may have lost its failure reason, and rounded
    scores can hide the margin over a threshold. The original log and browser errors stay on the lab machine.
  - The panel also reports leaks and any change to the device code since its approved commit.
- **Waiting for your look.** The fixes of the last 14 days that answer a note of his made on one of the five devices
  in a named view. Each has the note, the commit, when the fix went live, and a link that opens that view. The status:
  - *waiting*: no attended episode of his has run that view on that device since, with a build that holds the fix;
  - *re-seen*: such an episode exists;
  - *reopened*: a later note on the same device and view, of the same kind, shares two distinctive words with it;
  - *cannot be re-seen*: live, but no episode of the last 14 days, on any device, names that view, so only his look can
    close it. These fold apart, in gray.

  A fix whose commit leaves the note open ("not built", "left to the session that …") is not a fix of it. The headline
  counts only fixes seen on a device that an episode can re-see. A build
  with no recorded use has its own group. It may already be deployed.
- **What you noticed.** The day's notes about the page, with his words, the device, the view, the build, and how far
  behind the newest live build it was at that moment. Each says whether the instruments **caught** it (`yes`,
  `partly`, `no`), or had **no telemetry** at that moment:
  - a jerk is judged against the device's own 7-day baseline for that motion;
  - a visual complaint is judged against how often each detector fires on that device anyway. For ghosting, a firing is
    an episode's ghost frames per 1000 frames, plus each ghosting anomaly it carries. A ghost grade alone counts only
    on a device that rarely grades one.

  A note in which he says the meter missed what he saw is always `no`, and is marked as a bug of the meter. That
  includes a sentence whose subject is the meter, such as "the ghost count didn't show it". Complaints marked `no` go
  to the top of the fix queue. A request for a test or a tool is neither caught nor missed: it is listed as a request.
- **Fix queue.** Ranked: missed complaints first, then each red device's worst view, regressions, and amber devices.
  Read **Original measurements** for each note in a group. The listed readings,
  missing samples and meter judgements travel with the copied prompt and the
  daily Markdown. Follow the note time or episode number back to the source.
  An exit link is for inspection only. A tab switch can affect the last samples.
  For slow pointer motion, compare the dispatch delay and the time from dispatch
  to frame submission only when both came from the same trace entry. A missing
  timestamp leaves the start uncertain.
  Each complaint with a selected recording shows its own note ID, episode ID and CPU pressure in the queue
  and the copied prompt. Older recordings can have no load data. An unsupported browser, a blocked reading
  and an unreported value are all unknown. A quiet tab or another recording cannot establish machine load.
  For slow motion under high or unknown pressure, compare the same action at measured nominal or fair pressure
  when possible. Keep the original observation and its grade.
  Each item has its evidence and a prompt to paste into an agent session. The prompt gives:
  - the note it answers, with his words and its time, and its `REQUESTS.md` entry (or the instruction to write one,
    with its telemetry block, first);
  - the telemetry block itself, made from the local store by `tools/lib/notes-telemetry.mjs`;
  - Orbiflow's address of his view;
  - what to fix, and how to check it.

  A prompt never sends a session to his devices. A phone is reached through the lab only when his own message asks
  for it (`run.mjs --now --device <key> --hash`, which keeps every gate); without his word, by a replay at its size,
  headless on the mini (`lab/play4x.mjs --device pixel-9 --hash`). Counting from outside the page on a phone waits on
  his word (orbiflow `QUEUE.md`, decision 2). The iPad is replayed at its size on the mini, and the prompt says that is
  Chromium. The laptop is replayed headless on the mini only. The same queue is in `days/<date>/fix-queue.md`.
- **Builds and copies.**
  - The builds his devices ran, each against main: on main, rebased (the same change under another sha), off main, or
    unknown to git; how many commits and hours behind; how much of his use ran a stale build.
  - **Stale** is judged when he used the build: more than 2 hours (`score.staleHours`) of commits that touch the page
    behind the newest build any of his devices had run by then.
  - Builds are read from each page's own repository (`app.pages.<key>.repo`), Orbiflow's first: the jobs' own clone,
    never a session's working copy. A build Orbiflow's repository does not know is looked up in the old page's, which
    is frozen and so fetched at most once in his day (`<data root>/fetched.json`).
  - Which build each live copy of each page serves (GitHub Pages; the spacesheep copy, framed), and how far behind its
    page's main it is.
- **Main's health.** From the mini's night: the ratchet's new failures (those `test/check-baseline.json` does not name,
  after the ratchet's second run of them alone), by name, and what the page's own meters got wrong; the checks the
  baseline names that pass now; and the count of failing checks against the night before. A night judges a part of the
  checks. A failure whose section had no turn still stands, with the night it is from. The count is of all of main, from
  each section's last turn, and there is none before every section has had one.
- **Cells.** The cells the lab holds next, each a class · print · chart · action at its pace (`play@4` for Play at ×4),
  with why it was picked: named by a note, hot in his use, or carried from earlier days until it has run clean.
- **Views × devices.** The views he used that day, each cell with its skips and ghosts per 1000 attended frames. Each
  cell links to the exact address of that view.
- **Trend**: 14 days per device.
- **What it could not see today**: each gap, in words.

A step that failed (store, telemetry, notes, builds, live, recheck, cells, lab or score) shows at the top, in the
headline and in the section it would have filled. `summary.json` → `run.failures` says which and why, as does
`run.log`.

### The verdict

`lib/score.mjs`; the rule is in `CONTRACT.md`.

- *gray*: no live data and no lab result. It is never shown as zero.
- *green*: the rate is at or under the target's `greenPer1k`, and no note of the day on that device says it jerked.
- *red*: the rate is over `redPer1k`, or a note about a jerk on that device that the instruments missed.
- *amber*: anything else.

The tile says in words which rule fired.

### Which skips count

`lib/telemetry.mjs`, `countedSkips`. Every skip the page's own mark counted counts, whether the window was focused or
not. Some skips are listed apart and never just dropped:

- the last second before the page was hidden or closed;
- a page that had put itself to sleep;
- local copies (lab runs);
- other apps.

## Rules for his devices

The lab keeps these rules, and every gate only reads:

- **Never unlock a device or type a PIN, and never wake a sleeping one.** A locked or sleeping device is reported so.
- **Never change a setting.** That covers display, developer options, battery and browser settings: no stay-awake, no
  refresh-rate switch, no caffeinate.
- **Never read his browser tabs.** Open a target of our own and close it by its id. Never list tabs (`/json/list`,
  `/json`), and never activate, attach to or bring forward a tab of his. On the phones the run's tabs live in a browser
  context of its own; his own profile is used only with his approval.
- **Never bring an app to the front,** and never hide or focus another one.
- **No input on the phones.** The night and the on-demand runs only watch the page play.
- **adb.** Always `adb -s <serial>`, and leave other attached devices alone. Remove every `adb reverse` or `forward` a
  run added, and only those. Never start adb's server: a gate or a run that finds none refuses.
- **Never use a device he is using.** The gates read the idle time, the lock, the screen, the power and what is
  playing, live, and the runners read them again at their own start. While a run goes, the device is read every 2 s.
- **Never share a device with another run** (the busy gate). Over ssh it reads `ps -axo pid,etime,command` on the
  laptop.
  - For the laptop it refuses when it sees any of:
    - Playwright or a headless Chrome shell;
    - Google Chrome for Testing, safaridriver, chromedriver, geckodriver, msedgedriver or Appium;
    - a browser started with `--remote-debugging-port`, or with `--user-data-dir` under a temporary folder;
    - a node process running `eval-fleet`, `bench-*`, `stepped-cost`, `sync-android` or `frame-truth`, or another lab
      run (`m5-run.mjs`, `android-run.mjs`), or a browser with a lab run's profile.
  - For a phone it refuses when another process names its serial or runs `sync-android`, `bench-android`, scrcpy, Appium,
    another lab run or `adb … install`, or when adb's forward or reverse list is not empty.
  - Each run also works in a folder of its own on the laptop, and refuses when it finds that folder there.

  The why names the processes, never their paths: "busy: another run is using it (safaridriver)".
- **Run only the approved device code**, and **try each device first with him there** ("What needs his word").
- **Serve the page locally, with its telemetry off** (above). Never pass `skiplog=off` or `device=`: both persist in the
  browser's storage.
- **Every remote call is bounded.** ssh uses `-o BatchMode=yes -o ConnectTimeout=10`, and every remote call has a hard
  timeout.

## Private values

Serials, UDIDs, host names and the folders on his other machines come from `~/.config/jerk-daily.json`, never from
this repository, which is public. `run.mjs` reads it as `config.private`.

- **The keys:**
  - `hosts.m5`, `hosts.mini`;
  - `m5.work`, `m5.adb`, `m5.node`, `mini.repo`, `mini.work`;
  - `devices.pixel9.adbSerial`, `devices.pixel10.adbSerial`, `devices.ipad.udid`;
  - `refuse`: patterns the page must elide besides sheep's recording words, such as sheep's NDA mark or a private host
    name;
  - `labs.<device>`, `labApproved` (written by `--approve-lab --yes`);
  - optional: `m5.model` (the laptop's `sysctl -n hw.model`, which `m5-run.mjs` then requires), `hostSplit.study`
    (`{"url", "label"}`), and `approvals.pixel9OwnProfile` (his approval, in his words with the date).
- **The check over the repository.** `node --test test/no-private.test.mjs` runs on the Intel, where the private file
  is; elsewhere it skips.
  - It lists every file `git ls-files` knows, untracked ones included, and looks for these values: `hosts.*`,
    `devices.*.adbSerial`, `devices.*.udid` and `refuse[]` that are at least 6 characters long, and the home folder.
  - Shorter values are skipped and said so: the two host names are words of 2 and 4 letters that stand in dozens of
    files as ordinary words.
  - A hit names the file, the line and the key, never the value. Any hit under `tools/jerk-daily/` fails. A hit
    elsewhere fails unless it is on `KNOWN_LEAKS` (`lib/publish.mjs`), which is empty since Sat 12 Dec 2026.
- **The check before a publish.** The same scan runs over `out/index.html`, and over the words sent with it (the
  headline, the title), before anything is sent, a dry run included. A hit refuses the publish, naming where and which
  key.
- **The masks.** A lab result is masked whole before it is kept: the serial, the host aliases as whole words, the
  private paths in any form, and any home folder, said as `~`.
- **Tests read no private file** unless they name one (`deps.privatePath`). Fixtures are synthetic: serials like
  `SERIAL-TEST-123`, UDIDs of zeros, the host `example-host`, and made-up sentences for notes.

## What it cannot see (yet)

- **What the page does not measure.** The telemetry counts the page's own skips, pops, ghosting and sharpness grades.
  It cannot see a confusing control, wrong mathematics, a missing feature, or frames the display drops after the
  browser has handed them over. Notes about those are marked missed by design (`ui`, `math`, `feature`): that is what
  the notes are for.
- **The iPad in the lab.** It is scored from his use alone.
- **The rest of the grid.** The lab plays at ×4 and nothing else: no rest, drag, fling, zoom, slider, generator click
  or print switch, and no swipes on the phones.
- **Ghosting in the picture itself at ×4.** The ghosts are the page's own meter, the one he reads. A measure of the
  picture under Play is not built.
- **Skips on the mini.** It has no display at 60 Hz, so it measures the cost of a frame and the ghosts.
- **Safari**, on the laptop or the iPad.
- **The laptop's own screen.** The window server can skip refreshes of the built-in screen, and the page cannot see
  that.
- **A re-ask across devices.** The re-check queue reopens a fix only on the same device and view. Notes are linked to
  fixes through commit messages only.
- **Two hosts, two windows.** A device's rate mixes GitHub Pages and the spacesheep copy, which skips more. The tile
  splits them only when both drew 600 attended frames.
- **Older rows during a limited sync.** On the paid plan the collector reports a monthly allowance and a
  daily planning target. The sync and `preflight.mjs --telemetry-budget` compare reads with the target for
  the same period. Above 90% (`telemetry.maxReadShare`) a sync takes at most 8 pages (`telemetry.pagesPastShare`).
  If both usage endpoints lack a usable reading, the same cap applies with a pause between pages. An incomplete
  sync reports how many rows it saved and leaves the cursor at the last complete pass.
- **Devices he did not use that day.** No live data, so gray unless the lab reached them.
- **Notes it does not recognise as about the page.** Dictation garbles names; `lib/notes.mjs` lists the spellings it
  knows. A clip that never reached the cloud copy is not seen either.
- **Context.** Battery, heat, other tabs and other apps on the device.
- **An episode no rule places.** It is counted on neither page (`unknown` on the page and in run.log's `pages:` line).

## Run it by hand

A session never runs a device command without his own message: `--now --device`, `--attended`, and `--approve-lab
--yes`. Everything else here touches none of his devices.

```sh
cd tools/jerk-daily
node run.mjs --dry-run                         # real data, nothing published, no machine touched, no git fetch
node run.mjs --date 2026-12-09 --no-publish    # one day, everything but the publish
node run.mjs --date 2026-12-09 --steps telemetry,builds,notes,live,recheck,cells,score,page --no-publish
                                               # a past day from the store: no worker, no lab
node run.mjs --steps score,page                # re-score and re-render a day already made
node run.mjs --dry-run --fixtures fixtures/day --data /tmp/jerk-dry --date 2026-12-09   # the synthetic day, offline
node run.mjs --approve-lab                     # prints the device code he would approve; writes nothing
node lab/play4x.mjs --plan --night 2026-12-12 --prints a,b,c   # the rotation's cases for a night, no browser
node --test 'test/*.test.mjs'                  # Node 25 reads `--test test/` as a module path: give the files
```

The browser tools (`lab/play4x.mjs` with a browser, the ratchet, Orbiflow's `npm test`) run on the mini, never on the
Intel.

| flag | what it does |
|---|---|
| `--date YYYY-MM-DD` | his day: 03:00 to 03:00 Pacific. The default is yesterday's day before 12:00, else today's day so far. |
| `--steps a,b` | only these steps, of `store,telemetry,builds,notes,live,recheck,cells,lab,score,page,publish`. A step left out reads its file from the day's folder. If a step fails, the steps after it get nothing from it, never an older file. Without `store`, the worker is not asked. |
| `--mini-lab` | the 00:20 job: `store`, `telemetry`, `builds`, `notes`, `cells`, then the mini's lab, into `nights/<key>/`. No page. With `--date`, the day whose cells the night runs. |
| `--night` | a device round, inside 01:00 to 05:30 only. A held `run.lock` does nothing and exits 0. |
| `--now --device <key>` | one device now (`m5`, `pixel9`, `pixel10`), every rule of the night, the signs of him included; outside 01:00 to 05:30 only with `--attended`. **Only on his word.** `--hash '<address>'` plays that view (cleaned of its private keys); `--attended` says he is there, which a device's first run needs. |
| `--approve-lab` | prints the device code's diff from the approved commit to `origin/main` (or `--sha SHA`), and writes nothing. `--yes` writes that commit as `labApproved`: **only on his word**. |
| `--dry-run` | never publishes, touches no machine or device, fetches no git, and writes nothing outside the data root. With `--night` or `--now`: reads every rule and says what would start, and writes nothing at all, `run.log` included. |
| `--no-publish` | every step but the publish. |
| `--fixtures DIR` | reads `raw-telemetry.json`, `raw-notes.json`, `lab-<target>.json` and `git-history.json` from DIR instead of the worker, `recent_checkins`, the machines and git. Implies `--dry-run`. The data root defaults to `<data root>/fixture-runs`. |
| `--data DIR` | another data root. |
| `--config FILE` | another `config.json`. |
| `--repo DIR` | the headline page's git checkout (default `config.json` → `app.pages.orbiflow.repo`, the jobs' own clone). |
| `--seed FILE` | first import a saved export (JSONL of raw rows, or the export's JSON) into the store, with no network. |

- v2's `--devices-only` and `--if-idle` are gone: the device runs are the night's and on demand.
- The exit code is 0 when every step went well (or had nothing to do), 1 when a step failed, and 2 on a usage error.
- Only one run at a time: `run.lock` in the data root, taken over when its process is gone.
- A re-run whose data step fails, on a day that already has a good summary, keeps that day's summary, fix queue and
  history entry.

## The schedule

Three launchd agents on the Intel, made from the templates in `launchd/`. The templates hold no home path; the install
script fills them in.

| label | when | runs |
|---|---|---|
| `com.yaroslavvb.orbiflow-jerk-daily-mini` | 00:20 | `<data root>/bin/run-job.sh mini-lab` |
| `com.yaroslavvb.orbiflow-jerk-daily-night` | 01:15, 01:45, 02:15, 02:45, 03:15, 03:45, 04:15, 04:45 | `<data root>/bin/run-job.sh night` |
| `com.yaroslavvb.orbiflow-jerk-daily` | 06:05 | `<data root>/bin/run-job.sh daily` |

Each keeps nice 10 and low-priority IO, does not run at load, and logs to the data root's `run.log`. A Mac asleep at
the hour runs a missed job once, when it wakes; the night's window guard keeps that out of his morning.

The agents run the copy of `launchd/run-job.sh` that `install.sh --load` put in the data root's `bin/`, never the
clone's own file: no checkout can rewrite the script that picks the night's commit. A change to `run-job.sh` on main
reaches the jobs only when `install.sh --load` runs again.

**`run-job.sh <mode>`** never pulls, and never runs from a session's checkout:

1. The repository is `JD_REPO`, which the agents set to the jobs' own clone, `~/git/orbiflow-jerk-daily`. That clone
   must carry install.sh's mark (`git config jerkdaily.jobs true`).
2. If the data root's `STOP` file exists, it logs that and exits 0.
3. `git status --porcelain` must print nothing. Otherwise it logs "the jobs' clone has changes: not run" and exits 0.
   Nothing cleans the clone automatically: something unexpected wrote there.
4. It takes the data root's `run.lock` before anything changes in the clone. A live run holding it means "not run".
5. It fetches `origin`. If that fails, it goes on with the last fetched `origin/main`, whose sha the run records.
6. `night` checks out `labApproved`, detached. With none, it logs "no approved lab commit: no device round" and exits
   0. `mini-lab` and `daily` check out `origin/main`, detached: they run nothing on his devices.
7. It runs `node tools/jerk-daily/run.mjs` with `--mini-lab`, `--night`, or, for `daily`, `--date` his last whole day
   (the day that ended at 03:00), so a late run after a sleeping morning still makes the right day's page.

It commits nothing. All data goes to the data root.

**Install**, from a worktree of this repository: `bash tools/jerk-daily/launchd/install.sh`. It clones Orbiflow into
`~/git/orbiflow-jerk-daily` if that folder is missing, and stops if the folder is anything but a clean clone of it.
It renders the templates into the data root's `launchd/`, a folder launchd never reads, and checks them with `plutil
-lint`. Nothing is installed: no job starts at the next login or reboot. **`install.sh --load`** does the same, then
copies `run-job.sh` (as `origin/main` holds it) into the data root's `bin/`, copies the agents into
`~/Library/LaunchAgents/`, and loads them. **Uninstall:** `bash ~/git/orbiflow-jerk-daily/tools/jerk-daily/launchd/uninstall.sh`
boots the agents out and removes them and what `install.sh` staged, and leaves the clone and the data.

## Where the data lives

The data root is `~/drive.unsynced/artifacts/orbiflow-jerk-daily/` (`config.json` → `data`). It is private: never in
git, never in Dropbox. It was copied from the old root (`~/drive.unsynced/artifacts/jerk-daily/`, which is gone since Fri 1 Jan 2027: it held nothing that is not here): the
store with its cursor, `sync.json`, `history.json`, `cells.json` and `days/`. So the first sync here reads on from the
copied cursor, and asks the worker for nothing it already gave.

```
STOP                          touch it and no job runs anything until it is removed
bin/run-job.sh                the jobs' entry, copied there by install.sh --load (the agents run it)
launchd/                      the agents as install.sh rendered them, and the run-job.sh it staged
store/<date>.jsonl            the worker's raw rows, filed under his day, less the client's address and location
store/cursor.json             the newest stored row, from when the store is complete, when it last synced
fetched.json                  when the frozen old page's repository was last fetched (at most once in his day)
sync.json                     each sync attempt
cells.json                    the lab's carried cells, from day to day
nights/<key>/night.json       the night: its rounds, each device's state, the approval, the self-test, the device
                              time used, the runs' windows, and whether he ended it
nights/<key>/lab-<device>.json  a device's run, or its latest refusal in words; lab-mini.json is the mini's run
nights/<key>/selftest.json    the night's self-test
attended/<device>.json        the attended first run: when, the build, the Chrome version, the context mode
now/<YYYY-MM-DDTHHMM>-<device>.json  each on-demand run or refusal
days/<date>/telemetry.jsonl   slim episodes of his day, marked attended (one per line)
days/<date>/agg.json          per device (attended, unattended, basis, hosts, builds) and per view
days/<date>/baselines.json    the 7-day baselines per device and motion
days/<date>/builds.json       each build of the day against main, and main's head
days/<date>/notes.json        {date, clips, notes}: only the notes about the page, classified and joined
days/<date>/live.json         which build each live copy serves
days/<date>/recheck.json      the re-check queue
days/<date>/cells.json        the cells picked for the lab, and `play`: the Play at ×4 cells (his named views, his
                              most used of the week, and the named notes no address could be found for)
days/<date>/ghosts.json       his ghosts on Orbiflow by device and by view, over the 7 days to the day's end
days/<date>/leak.json         the leak check of the night after the day
days/<date>/lab-<target>.json a hold written for that day, or what the morning's lab step read for the target
days/2026-12-11/v2/           v2's lab results of the old page, copied in at the move; read by nothing
days/<date>/summary.json      everything the page shows, plus `run` (how each step went)
days/<date>/fix-queue.md      the fix queue with its prompts
days/<date>/index.html        the day's page, as last rendered (out/index.html is the last run's, of any day)
history.json                  per-day, per-device rates for the trends (60 days)
out/index.html                the page, as published
out/headline.txt              one line, the day's verdict, for other pages to quote
run.log                       one line per step per run
fixture-runs/                 what `--fixtures` runs write when given no `--data`
```

The store keeps raw rows (about 15 to 20 MB a day) so that a day can be counted again, minus the client's address and
location (`SCRUBBED_FIELDS`). Only slim episodes go into the day folders.

## Changing a target or a device

Targets live in `config.json` → `devices[]`. To change one, edit `target.greenPer1k` and `target.redPer1k` (or
`ghostTarget`), and say in `target.why` whose words or which evidence set it, with the date. The next run uses it.
History is not rescored.

| device | green at or under | red over | from |
|---|---|---|---|
| M5 Max laptop | 0 | 2 | his words, 11 Dec 2026: no skip at all |
| M4 mini | 1 | 5 | next to the M5 |
| M4 iPad Pro | 2 | 5 | the coverage lens, 11 Dec 2026 |
| Pixel 10 Pro XL | 10 | 15 | the coverage lens (5 once met) |
| Pixel 9 Pro XL | 5 | 8 | the coverage lens |

A device is recognised by `match.dev`, a regex over the telemetry's device label, and optionally `match.vpAny`, where
one of the viewport's two numbers must be in the list. The first match in the list wins. The patterns are anchored,
because other people's M5 Pro, Pixel 10 Pro and Pixel 9 Pro open the public page too.

The lab's sizes for his screens come from Orbiflow's `tools/lib/devices.mjs`, never from a size of the lab's own.

## Publishing

`lib/publish.mjs` drives flush-util's `sheep`, which scrubs the page, stages it, deploys it, re-reads the tier and
writes the ledger. Each run:

1. The scan for private values (above). A hit sends nothing.
2. `sheep info orbiflow-jerk-daily --json` says whether the space exists, and its tier.
3. Every later day: `sheep publish out/index.html --space orbiflow-jerk-daily --private --as-rendered --name
   '<headline>' --background`. It is sent only when `sheep info` says the space is private. On an update `--private` is
   the tier sheep expects, so sheep checks the live tier again itself and sends nothing if the space is anything else.
   `--background` saves the version without moving the space up his Recent list: an automatic update, told apart from
   his own, as he asked on 25 Oct 2026.
4. The first time only: `sheep publish out/index.html --new --slug orbiflow-jerk-daily --title 'Orbiflow: the state of
   jerk, daily' --private --as-rendered --name '<headline>'`.

The page carries his notes word for word, so it is only ever private. `--private` is on every publish. A
`config.publish.tier` other than `private` is refused. If `sheep info` cannot tell (not signed in, no network, a
visibility it does not name), nothing is sent. Sharing the page more widely is his own act on spacesheep.

sheep refuses a page that contains its recording words (`recording`, `transcri…`, `recorder`, `Hi-Q`, `tape`, …)
before anything is sent. So `lib/page.mjs` elides those words, with the rest of the word they are in, as `[…]` in every
string of the day's data before rendering (`maskRefused`): a note that says one still goes out. `summary.json` and
`fix-queue.md` keep his words. Nothing passes sheep's `--scrub-ok` override: `refusedArgv` checks every publish command
before it runs, and allows no flag but the ones above.

## Files

| file | part |
|---|---|
| `run.mjs` | the orchestrator: flags, steps, modes (daily, `--mini-lab`, `--night`, `--now`, `--approve-lab`), atomic writes, run.log, the lock |
| `lib/day.mjs` | his day, the config, `~`, the title |
| `lib/night.mjs` | the night: the window, the night's key, the budget, the attended rule, the self-test, the signs of him, a laptop at rest |
| `lib/lab/approval.mjs` | the approved commit: the device code's paths, the check before every device run, `--approve-lab`'s diff |
| `lib/pages.mjs` | the pages scored (`app.pages`, `app.split`) and which page an episode belongs to |
| `lib/store.mjs` | the local store of raw rows: sync (within the read budget), seed, read a range |
| `lib/telemetry.mjs` | slim, device tags, counted skips, ghosts, attended episodes, aggregates by device, view and host |
| `lib/baselines.mjs` | 7-day baselines per device and motion; whether a jerk complaint was caught |
| `lib/notes.mjs` | `recent_checkins` → page notes → classify → join with telemetry; the ghosts of each episode, by device and view |
| `lib/builds.mjs` | builds against each page's main (read-only git, one fetch a run; the frozen page's once a day) |
| `lib/live.mjs` | the build each live copy of each page serves |
| `lib/recheck.mjs` | fixes linked to his notes, and whether he has seen them since |
| `lib/lab/cells.mjs` | the cells the lab holds, with their pace |
| `lib/lab/index.mjs` | dispatch to the lab modules, and the `labs` switches |
| `lib/lab/mini.mjs`, `lab/mini-lab.sh`, `lab/mini-result.mjs` | the mini's lab |
| `lab/play4x.mjs` | Play at ×4 in headless Chrome: the night's cells and the rotation, or one address at one of his screens |
| `lib/lab/devices.mjs`, `lab/m5-run.mjs`, `lab/android-run.mjs`, `lab/parse.mjs` | the gated device runs and their read-only gates |
| `lib/score.mjs` | verdicts, trends, regressions, blind spots, the night's Play at 4x, the fix queue, history |
| `lib/page.mjs` | the page: one self-contained file |
| `lib/publish.mjs` | the scan for private values, `sheep info` and `sheep publish` |
| `launchd/` | the three jobs' templates, `run-job.sh`, `install.sh` and `uninstall.sh` |
| `fixtures/` | synthetic data for `--fixtures` and the tests (`fixtures/day/make.mjs` writes the day) |
| `test/*.test.mjs` | `node --test --test-concurrency=2 'test/*.test.mjs'`; `test/layout.test.mjs` checks the folder's place in Orbiflow's repository, `test/no-private.test.mjs` the private values |

`CONTRACT.md` holds the interfaces between the parts. Read it before changing one.
