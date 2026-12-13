# Fenchel–Nielsen Telemetry Collector & Dashboard

Moved here on Sat 12 Dec 2026, at his word ("yes, [the telemetry] collector should move to Orbiflow"), from
[`animated-groups-fable`, `standalone/fenchel-nielsen-telemetry`](https://github.com/yaroslavvb/animated-groups-fable/tree/4ee71834/standalone/fenchel-nielsen-telemetry)
at `4ee71834`, which has its history until then. The Worker, its address, its database and its keys did not change. The
frozen Fenchel–Nielsen page still reports to it (`app: 'cut'`).

Cloudflare Worker + D1 backend for Fenchel–Nielsen operations and frame-skip telemetry (`fn-telemetry`).

**Two pages report here.** The frozen Fenchel–Nielsen page of `animated-groups-fable` sends `app: 'cut'` (its simplified page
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

## What a read costs

The store counts every row a question looks at, not the rows it answers with, against 5 million a day (the day turns
over at 00:00 UTC; `/api/health` gives the share spent). On 12 Dec 2026 a day stood at 14 million. What was mended, and
what to keep to:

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

## Keys

Deleting records and renaming a device take a key, sent as `X-Telemetry-Key: <key>` or `Authorization: Bearer <key>`;
without it the answer is 401 and nothing changes. The dashboard asks for it the first time it is needed and keeps it in
that browser. The Worker holds only its SHA-256, the secret `WRITE_KEY_SHA256`; with no such secret these calls are shut.
Reporting (`POST /api/ingest`) and reading take no key. The dashboard's password is a separate secret,
`DASHBOARD_PASS_SHA256`.

`bash scripts/new-secret.sh write-key` and `bash scripts/new-secret.sh password` each make a new one, keep it in this
Mac's login Keychain (`orbiflow-telemetry-write-key`, `orbiflow-telemetry`), print it nowhere, and set the secret;
`--dry-run` tries every step that stays on the Mac.

## Local Testing

```bash
cd collector
npm test
```

## Deployment (Coordinator)

1. Provision D1 (`wrangler d1 create fn-telemetry-db`) and set `database_id` in `wrangler.jsonc`.
2. Initialize schema (`npm run db:init`).
3. Deploy Worker + Assets (`npm run deploy`). Deploy only a tree that holds `origin/main`: the live Worker is
   whatever tree was deployed last, so a deploy from an older tree takes away what `main` had gained since (the
   links to Orbiflow, for one). `curl -s https://fn-telemetry.mathornament.workers.dev/agent.json | grep -c
   orbiflowGithubPages` says 1 while they are there.
