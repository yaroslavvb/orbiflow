// by-case.mjs — the by-case census: the places in the page's source that ask which print, which chart or which
// device it is, counted from each file's text, and the count set against the most each file may hold
// (test/by-case-baseline.json). It is what tools/by-case.mjs works out apart from reading the files.
//
// Why (docs/reports/skips-ghosts-refactors, sections 3 to 5): each note that named a case left a case behind in the
// code, and at commit df5c945 (Sun 13 Dec 2026) 706 places asked. A change to any one of them moves the picture of
// views nobody named. His word that day: "The 706 places to decide how to draw frame is too much. It needs to be
// centralized". So the count may only go down. A decision by case belongs to the plan (src/plan-*.js and
// src/device-profile.js): pure modules that a tool can list. An engine carries a plan out and asks nothing.
//
// Everything here is text in, numbers out: nothing is read from the disk, and nothing is asked of git or the clock.

export const KINDS = ['print', 'device', 'chart'];

/**
 * What counts, exactly. These three expressions gave 80, 473 and 153 places, 706 in all, over src/*.js at commit
 * df5c945, and the baseline was recorded by them. A change to one of them changes every count: it comes with a
 * baseline recorded anew, and the commit says so. They read the text and not the program, so a comment or a string
 * that names a case is a place too; the 706 were counted that way.
 * (`fields`, the print that the page calls Waves, came into the first on Wed 30 Dec 2026, with the print itself. No
 * file had asked for it at df5c945, so the 706 are what they were.)
 */
export const RULES = Object.freeze({
  print: /(?:print(?:Kind)?|\.kind|kind)\s*[!=]==?\s*'(jets|fluid|fields|waves|clocks|scrolls|chain|pebbles|commas|weave|kagome|drops|pinwheels|rings|ripples)'/g,
  device: /(isPhone|isTablet|tablet_high|mobile_low|mobile_mid|desktop_high|gpuClass|isIOS|isSafari|isWebKit|isAndroid|SYNC_ANDROID|PowerVR)/g,
  chart: /chart\w*\s*[!=]==?\s*'(disc|uhp|klein|globe|stereo|peirce|projdisc|lambert|plane|proj|riemann|ring)'/g,
});

/**
 * The files of src/ that the build writes itself (GENERATED in tools/build.mjs): copies of what is written somewhere
 * else. The census does not read them. Two, the geo worker and the maker of the drawings of a surface, are minified bundles of modules of src/, which are
 * counted where they are written; a plan's frozen table that reaches the bundle would otherwise be refused there as
 * an engine's new place, in a file that is nobody's, when the bundle is next made again. The other three are lists of
 * data made from cards/ and data/ (JSON), which the census does not read either; none of them holds a place.
 * test/by-case.test.js holds this list to the build's.
 */
export const GENERATED = Object.freeze(['src/cards-data.js', 'src/famous-data.js', 'src/geo-worker-data.js', 'src/play-cache-data.js', 'src/surface-worker-data.js']);
export const isGenerated = (file) => GENERATED.includes(file);

/** The files the census reads, by their path from the repository's root: src/*.js as a shell lists them, so nothing under src/vendor and no file whose name begins with a dot; and not the files the build generates. */
export const isCounted = (file) => /^src\/[^/.][^/]*\.js$/.test(file) && !isGenerated(file);

/** The plan: the files where deciding by case is the job. They are counted apart, against no one. */
export const isPlan = (file) => /^src\/(?:plan-[^/]*|device-profile)\.js$/.test(file);

const CUT = 180;   // a longer line is shown as the stretch around the place (the longest that holds one is 299 signs)

/**
 * One file's text, read: for each kind the places that count, in the order they stand.
 * A place is { line, col, asks, text }: the line it begins on and the column, both from 1; the name it asks for
 * (jets, uhp, isPhone); and that line without the space around it. A line longer than CUT is shown as the stretch
 * around the place, and kept whole beside it as `whole`: a place is told from another by its whole line (words),
 * for the stretch begins where the line does and would shift with its indent.
 */
export function placesOf(text) {
  const s = String(text == null ? '' : text), starts = [0], out = {};
  for (let i = s.indexOf('\n'); i >= 0; i = s.indexOf('\n', i + 1)) starts.push(i + 1);
  for (const kind of KINDS) {
    const places = [];
    let li = 0;
    // (a copy of the expression each time: one that .test() or .exec() has used remembers where it stopped)
    for (const m of s.matchAll(new RegExp(RULES[kind].source, 'g'))) {
      while (li + 1 < starts.length && starts[li + 1] <= m.index) li += 1;
      const from = starts[li], to = li + 1 < starts.length ? starts[li + 1] - 1 : s.length;
      const place = { line: li + 1, col: m.index - from + 1, asks: m[1], text: s.slice(from, to).trim() };
      if (to - from > CUT) {
        const a = Math.max(from, m.index - 60), b = Math.min(to, a + CUT);
        place.whole = place.text;
        place.text = `${a > from ? '…' : ''}${s.slice(a, b).trim()}${b < to ? '…' : ''}`;
      }
      places.push(place);
    }
    out[kind] = places;
  }
  return out;
}

/** The words a place is told by: its whole line without the space around it, however much of it is shown. */
const words = (p) => p.whole || p.text;

/** How many places of each kind, and in all: { print, device, chart, all }. */
export function countsOf(places) {
  const c = { print: 0, device: 0, chart: 0, all: 0 };
  for (const kind of KINDS) { c[kind] = places && places[kind] ? places[kind].length : 0; c.all += c[kind]; }
  return c;
}

/**
 * Many files, read. `texts` is { file: text }, a Map, or pairs of [file, text], each file by its path from the
 * repository's root; one that the census does not read (isCounted) is left out.
 * Returns { read, files: { file: its places } }, the files in the order of their names.
 */
export function census(texts) {
  const pairs = (texts instanceof Map ? [...texts] : Array.isArray(texts) ? [...texts] : Object.entries(texts || {})).filter(([file]) => isCounted(file));
  pairs.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  const files = {};
  for (const [file, text] of pairs) files[file] = placesOf(text);
  return { read: pairs.length, files };
}

/** What a line of the baseline allows of one kind: a whole number, and never less than none, whatever a hand wrote. */
const most = (a, kind) => Math.max(0, Math.floor(Number(a && a[kind]) || 0));

/**
 * A census set against the baseline: test/by-case-baseline.json as it reads, { files: { file: { print, device,
 * chart } } }, or null when nothing is to be judged (the count of another commit).
 *   rows     every file that holds a place or is named: { file, plan, print, device, chart, all, allowed, gone }
 *   over     a file and kind with more places than the baseline allows, and a file it does not name may hold none:
 *            what the ratchet refuses. { file, kind, now, allowed, named, places }
 *   under    a file and kind with fewer, or a named file that is gone or is the plan's now: what tightening takes
 *            out. { file, kind, now, allowed, gone?, plan? }
 *   now, allowed, plan     sums by kind and in all: the engines' places, what the baseline allows, the plan's places
 *   files, planFiles       how many files hold a place
 *   excess, slack          how many places are over, and how many can be tightened
 *   share    the plan's places among all the places, from 0 to 1
 */
export function compare(c, baseline) {
  const judged = !!baseline, named = (baseline && baseline.files) || {};
  const zero = () => ({ print: 0, device: 0, chart: 0, all: 0 });
  const v = { judged, read: c.read, rows: [], over: [], under: [], now: zero(), allowed: zero(), plan: zero(), files: 0, planFiles: 0, excess: 0, slack: 0, share: 0 };
  for (const file of [...new Set([...Object.keys(c.files), ...Object.keys(named)])].sort()) {
    const places = c.files[file] || null, plan = isPlan(file), n = countsOf(places), a = named[file] || null;
    if (n.all || a) v.rows.push({ file, plan, ...n, allowed: a ? { print: most(a, 'print'), device: most(a, 'device'), chart: most(a, 'chart') } : null, gone: !places });
    if (n.all) v[plan ? 'planFiles' : 'files'] += 1;
    for (const kind of [...KINDS, 'all']) v[plan ? 'plan' : 'now'][kind] += n[kind];
    if (!judged) continue;
    for (const kind of KINDS) {
      const now = plan ? 0 : n[kind], allowed = most(a, kind);
      v.allowed[kind] += allowed; v.allowed.all += allowed;
      if (now > allowed) { v.over.push({ file, kind, now, allowed, named: !!a, places: places[kind] }); v.excess += now - allowed; }
      else if (now < allowed) { v.under.push({ file, kind, now, allowed, ...(places ? (plan ? { plan: true } : {}) : { gone: true }) }); v.slack += allowed - now; }
    }
  }
  v.share = v.now.all + v.plan.all ? v.plan.all / (v.now.all + v.plan.all) : 0;
  return v;
}

/**
 * The places of `now` that `then` does not hold, both of one kind. Each place of `then` answers for one of `now` on a
 * line of the same words (which then asks the same): a line that only moved is not new, a line that was changed is,
 * and of two lines alike the later one is.
 */
export function newPlaces(now, then) {
  const had = new Map();
  for (const p of then || []) had.set(words(p), (had.get(words(p)) || 0) + 1);
  return (now || []).filter((p) => { const n = had.get(words(p)) || 0; if (n) had.set(words(p), n - 1); return !n; });
}

/**
 * Which of the places that are new to a file stand on a line that left another file: a move, told by the line's words.
 * `fresh` is the new places of one file and kind; `left` is [{ file, places }], what each other file lost of that
 * kind. A place of `left` that answers for one here is taken out of it, so that a line which left once answers once
 * (for the next file asked, too). `also` is the same files' losses as other commits saw them (entries of the same
 * shape, one to a file and commit): the line that answered is taken out of each entry of its file there too, once, so
 * that it answers once whatever commits brought its copies. Returns { moved, from }: how many, and the files they
 * left, by their names.
 */
export function movedOf(fresh, left, also = []) {
  const from = new Set();
  let moved = 0;
  for (const p of fresh || []) {
    for (const l of left || []) {
      const i = l.places.findIndex((q) => words(q) === words(p));
      if (i < 0) continue;
      l.places.splice(i, 1); from.add(l.file); moved += 1;
      for (const a of also || []) {
        const j = a.file === l.file ? a.places.findIndex((q) => words(q) === words(p)) : -1;
        if (j >= 0) a.places.splice(j, 1);
      }
      break;
    }
  }
  return { moved, from: [...from].sort() };
}

/** Places gathered by the line they stand on: [{ line, n, asks: [each place's name], text }]. */
export function byLine(places) {
  const out = [];
  for (const p of places || []) {
    const last = out[out.length - 1];
    if (last && last.line === p.line) { last.n += 1; last.asks.push(p.asks); } else out.push({ line: p.line, n: 1, asks: [p.asks], text: p.text });
  }
  return out;
}

/** What a baseline allows of each kind in all its files: { print, device, chart, all }. */
export function sumsOf(baseline) {
  const sum = { print: 0, device: 0, chart: 0, all: 0 };
  for (const a of Object.values((baseline && baseline.files) || {})) for (const kind of KINDS) { sum[kind] += most(a, kind); sum.all += most(a, kind); }
  return sum;
}

/**
 * The baseline after a census: each number the lower of itself and today's count; a file left with none goes. Nothing
 * is raised and no file is put in. While a file is over in a kind, no number of that kind is lowered: its places may
 * have come from a file that now holds fewer, and the deal that follows needs the room they left (deal, below). The
 * words of "about" are this tool's of today, so that what the file says of itself follows the tool that writes it.
 */
export function tighten(baseline, c) {
  const over = new Set(compare(c, baseline).over.map((o) => o.kind)), files = {};
  for (const [file, a] of Object.entries((baseline && baseline.files) || {})) {
    const n = countsOf(isPlan(file) ? null : c.files[file]), row = {};
    let any = 0;
    for (const kind of KINDS) { row[kind] = over.has(kind) ? most(a, kind) : Math.min(most(a, kind), n[kind]); any += row[kind]; }
    if (any) files[file] = row;
  }
  return { ...baseline, about: ABOUT, files };
}

/**
 * The baseline dealt again, for places that moved between files (a file renamed or split, a helper put into another
 * file): today's count for every engine file that holds a place, so that a file the places came to is named, the one
 * they left is lowered, and one that is gone is named no more. A deal gives no room: `rose` lists each kind of which
 * the tree holds more than `within` allows in all its files (the baseline itself, unless another is given), and a
 * deal that has such a kind is not to be written. "about" is this tool's words, as tighten writes it. Returns
 * { baseline, rose: [{ kind, holds, allowed }] }.
 */
export function deal(baseline, c, within = baseline) {
  const next = { ...baseline, about: ABOUT, files: firstBaseline(c).files }, holds = sumsOf(next), allowed = sumsOf(within);
  return { baseline: next, rose: KINDS.filter((kind) => holds[kind] > allowed[kind]).map((kind) => ({ kind, holds: holds[kind], allowed: allowed[kind] })) };
}

/**
 * A baseline set against an earlier one (a commit's, for --since): what in it was raised. The command lowers a number
 * (--tighten), and raises one only in a deal, which gives a file what it holds today and leaves no kind's sum higher.
 * So a hand is seen by:
 *   sums    a kind of which the baseline allows more in all its files than the earlier one did: { kind, allowed, then }
 *   files   a number above the earlier one's (a file it did not name had none) that is also above what its file holds
 *           today: room that no deal gave. { file, kind, allowed, then, named, holds }
 * `c` is the census of the tree the baseline stands in. Both lists are empty where nothing was raised.
 */
export function raisedSince(baseline, then, c) {
  const allowed = sumsOf(baseline), was = sumsOf(then), old = (then && then.files) || {};
  const sums = KINDS.filter((kind) => allowed[kind] > was[kind]).map((kind) => ({ kind, allowed: allowed[kind], then: was[kind] })), files = [];
  for (const file of Object.keys((baseline && baseline.files) || {}).sort()) {
    const holds = countsOf(isPlan(file) ? null : c.files[file]);
    for (const kind of KINDS) {
      const a = most(baseline.files[file], kind), b = most(old[file], kind);
      if (a > b && a > holds[kind]) files.push({ file, kind, allowed: a, then: b, named: !!old[file], holds: holds[kind] });
    }
  }
  return { sums, files };
}

/**
 * What --since found, in words. `since`: { commit, asked, at, why, raised }: the commit named; whether its baseline
 * could be read; the commit it was read at (the one this tree and the named commit both come from); why not; and what
 * raisedSince gave.
 */
export function sinceWords(since, { baselinePath = 'test/by-case-baseline.json', tool = 'node tools/by-case.mjs' } = {}) {
  const name = `since ${since.commit}${since.at && since.at !== since.commit ? ` (read at ${since.at}, the commit this tree and it both come from)` : ''}`;
  if (!since.asked) return [`${name}: not asked: ${since.why}`];
  const { sums, files } = since.raised;
  if (!sums.length && !files.length) return [`${name}: no number of ${baselinePath} was raised`];
  const lines = [`RAISED ${name}: ${baselinePath} allows more than it did there. It is written by ${tool} alone, which lowers a number (--tighten) and raises one only in a deal of places that moved (--deal): to what the file holds today, and with no kind's sum higher. A number that stands above what its file holds only because the file lost places after a deal is lowered by --tighten. Anything else was written by a hand: take that commit's baseline again (git checkout ${since.at || since.commit} -- ${baselinePath}) and let the command write it.`];
  for (const x of sums) lines.push(`  - ${x.kind}: ${x.allowed} in all its files, and ${x.then} there`);
  for (const x of files) lines.push(`  - ${x.file}, ${x.kind}: ${x.allowed}, and ${x.named ? x.then : 'the file not named'} there; the file holds ${x.holds}`);
  return lines;
}

/**
 * A baseline that a merge left with its marks, as its two sides: { ours, theirs }, each the whole text as that side
 * had it. Null when the text holds no such marks, or holds them out of their order.
 */
export function sidesOf(text) {
  const ours = [], theirs = [];
  let where = 'both', seen = 0;
  for (const raw of String(text == null ? '' : text).split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (/^<{7}( |$)/.test(line)) { if (where !== 'both') return null; where = 'ours'; seen += 1; }
    else if (/^\|{7}( |$)/.test(line)) { if (where !== 'ours') return null; where = 'base'; }        // (the common text, where git was asked to show it)
    else if (line === '=======') { if (where !== 'ours' && where !== 'base') return null; where = 'theirs'; }
    else if (/^>{7}( |$)/.test(line)) { if (where !== 'theirs') return null; where = 'both'; }
    else { if (where === 'both' || where === 'ours') ours.push(raw); if (where === 'both' || where === 'theirs') theirs.push(raw); }
  }
  return seen && where === 'both' ? { ours: ours.join('\n'), theirs: theirs.join('\n') } : null;
}

/**
 * Two baselines as one, for the two sides of a merge: the lower number of each kind for a file that both name, and
 * a file that one of them names no more is named no more. No number of the result is above either side's.
 */
export function lowerOf(a, b) {
  const files = {};
  for (const [file, x] of Object.entries((a && a.files) || {})) {
    const y = b && b.files ? b.files[file] : null, row = {};
    if (!y) continue;
    let any = 0;
    for (const kind of KINDS) { row[kind] = Math.min(most(x, kind), most(y, kind)); any += row[kind]; }
    if (any) files[file] = row;
  }
  return { ...a, files };
}

/** What the baseline says of itself, its "about": written by --init, and again by every --tighten and --deal. */
export const ABOUT = 'The places in src/*.js (not src/vendor, nor the files the build writes itself) that ask which print, which chart or which device it is, counted by the three expressions of tools/lib/by-case.mjs: the most each file may hold of each kind. test/by-case.test.js refuses a file that holds more, and a file not named here may hold none. src/plan-*.js and src/device-profile.js are the plan, where deciding by case is the job: they are not counted against anyone. No kind\'s sum here ever rises. node tools/by-case.mjs --tighten lowers a number to the count of the day; after places moved between files, --deal moves a file\'s room to the file they went to, which raises that file\'s number and adds nothing. This file is written by that command, by its one keeper, and by no hand. "recorded" is the first count and stays as it is.';

/** A first baseline: every engine file that holds a place, with today's counts. */
export function firstBaseline(c, { at = '', build = '' } = {}) {
  const files = {}, total = { print: 0, device: 0, chart: 0 };
  for (const [file, places] of Object.entries(c.files)) {
    const n = countsOf(places);
    if (isPlan(file) || !n.all) continue;
    files[file] = { print: n.print, device: n.device, chart: n.chart };
    for (const kind of KINDS) total[kind] += n[kind];
  }
  return { about: ABOUT, recorded: { at, build, ...total, total: total.print + total.device + total.chart }, files };
}

const KEY = 36;   // the column the numbers begin at. It is fixed, so that a file that leaves moves no other line.

/** The baseline as text: one file to a line, in the order of their names, so that a change to it reads in a diff. */
export function baselineText(b) {
  const files = (b && b.files) || {};
  const row = (file) => `  ${`${JSON.stringify(file)}:`.padEnd(KEY)}{ ${KINDS.map((kind) => `${JSON.stringify(kind)}: ${String(most(files[file], kind)).padStart(3)}`).join(', ')} }`;
  const rows = Object.keys(files).sort().map(row).join(',\n');
  return `{\n "about": ${JSON.stringify((b && b.about) || '')},\n "recorded": ${JSON.stringify((b && b.recorded) || {})},\n "files": {${rows ? `\n${rows}\n ` : ''}}\n}\n`;
}

const count = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
/** The names a line asks for, each once: "isPhone ×2, gpuClass". */
const said = (asks) => [...new Set(asks)].map((a) => { const k = asks.filter((x) => x === a).length; return k > 1 ? `${a} ×${k}` : a; }).join(', ');

/** The table by file and kind: the engines with the most places first, their sum, and the plan apart with its share. */
export function table(v) {
  const engines = v.rows.filter((r) => !r.plan).sort((x, y) => y.all - x.all || (x.file < y.file ? -1 : 1)), plans = v.rows.filter((r) => r.plan && r.all);
  const W = Math.max(34, ...v.rows.map((r) => r.file.length + 4));
  const cell = (x) => String(x || '.').padStart(8);
  const line = (name, c, note = '') => `${name.padEnd(W)}${cell(c.print)}${cell(c.device)}${cell(c.chart)}${cell(c.all)}${note ? `   ${note}` : ''}`;
  const note = (r) => {
    if (!v.judged) return '';
    if (r.gone) return 'gone: its line can be tightened away';
    return KINDS.map((kind) => { const d = r[kind] - (r.allowed ? r.allowed[kind] : 0); return d > 0 ? `NEW: ${kind} +${d}` : d < 0 ? `${kind} ${d}, can be tightened` : ''; }).filter(Boolean).join('; ');
  };
  const lines = [`${''.padEnd(W)}${'print'.padStart(8)}${'device'.padStart(8)}${'chart'.padStart(8)}${'all'.padStart(8)}`];
  for (const r of engines) lines.push(line(r.file, r, note(r)));
  lines.push(line(`the engines, ${count(v.files, 'file')} of ${v.read}`, v.now));
  if (v.judged) lines.push(line('the baseline allows', v.allowed));
  lines.push('');
  if (!plans.length) lines.push('the plan (src/plan-*.js, src/device-profile.js): no such file holds a place yet');
  else {
    lines.push('the plan (src/plan-*.js, src/device-profile.js), where deciding by case is the job: counted against no one');
    for (const r of plans) lines.push(line(r.file, r));
    lines.push(line(`the plan, ${count(v.planFiles, 'file')}`, v.plan));
  }
  lines.push(`the plan's share: ${v.plan.all} of ${count(v.now.all + v.plan.all, 'place')} (${Math.round(v.share * 100)}%)`);
  lines.push(`not read: src/vendor, and the files the build writes itself (${GENERATED.map((f) => f.replace(/^src\//, '')).join(', ')})`);
  return lines;
}

const LIST = 12;   // the lines shown for one file and kind; --why shows them all

/**
 * Of the places a file holds over what it may: how many are new, and how many only moved in from another file.
 * `o.moved` is how many of the lines listed for it (`o.lines`) left another file, where the tool could ask git; where
 * it could not, every one counts as new. What is over is counted as new first: a file with room for two that took in
 * two moved lines and a new one is over by the new one.
 */
function overParts(o) {
  const over = o.now - o.allowed;
  if (!Number.isInteger(o.moved)) return { fresh: over, moved: 0 };
  const fresh = Math.min(over, Math.max(0, (o.lines || byLine(o.places)).reduce((n, l) => n + l.n, 0) - o.moved));
  return { fresh, moved: over - fresh };
}

/** Of all the places that are over: { fresh, moved }, how many are new and how many only moved. */
export function overSums(v) {
  const fresh = v.over.reduce((n, o) => n + overParts(o).fresh, 0);
  return { fresh, moved: v.excess - fresh };
}

/**
 * The verdict in words: the lines a person or an agent reads. The first says it all in one. For each file and kind
 * that is over, the tool has put beside it the lines that are new to the file (`lines`, as byLine gives them), how it
 * told them (`told`: 'all' when the baseline allows none, 'git' against an earlier version, 'none' when it could not),
 * the commit that brought them (`since`), and how many of them stand on a line that left another file (`moved`, with
 * `from`: places that moved are not new); without those, every line of the kind is listed and counts as new.
 */
export function report(v, { baselinePath = 'test/by-case-baseline.json', tool = 'node tools/by-case.mjs' } = {}) {
  const head = `by-case: ${count(v.now.all, 'place')} in ${count(v.files, 'file')} of src/ ask which print, chart or device it is`;
  if (!v.judged) return [`${head} (print ${v.now.print}, device ${v.now.device}, chart ${v.now.chart}); nothing is judged`];
  const lines = [], parts = v.over.map(overParts);
  const fresh = parts.reduce((n, x) => n + x.fresh, 0), moved = v.excess - fresh;
  if (v.over.length) lines.push(`${head}: ${[fresh ? `${fresh} of them NEW` : '', moved ? `${moved} moved into a file that may not hold them` : ''].filter(Boolean).join(' and ')}${v.slack ? `; ${v.slack} fewer than allowed in other lines` : ''}`);
  else if (v.slack) lines.push(`${head}: ${v.slack} fewer than ${baselinePath} allows; the one who keeps that file takes them out of it (${tool} --tighten), and a lane leaves it as it is`);
  else lines.push(`${head}: as many as ${baselinePath} allows`);
  if (v.over.length) {
    const files = (list) => [...new Set(list.map((x) => x.file))].join(', ');
    // (a kind in which one file is over while another holds fewer than it may, and git could not tell which of the
    //  lines left another file: its places may only have moved. Where git told, the file's own line says what it found:
    //  files under their line are the rule while lanes take places out, and most of them did not lose these lines)
    const maybe = KINDS.map((kind) => {
      const o = v.over.filter((x, i) => x.kind === kind && parts[i].fresh && !Number.isInteger(x.moved)), u = v.under.filter((x) => x.kind === kind);
      return o.length && u.length ? `${kind}: ${count(o.reduce((n, x) => n + parts[v.over.indexOf(x)].fresh, 0), 'place')} over in ${files(o)}, and ${u.reduce((n, x) => n + x.allowed - x.now, 0)} fewer than allowed in ${files(u)}` : '';
    }).filter(Boolean);
    const keeper = `${baselinePath} is then dealt again by the one who keeps that file, and not by a lane: ${tool} --deal gives every file today's count, and is refused where a kind's sum would rise. A lane says in its report which places moved, and from where.`;
    if (fresh) lines.push(`NEW (${count(fresh, 'place')}): a place that asks which print, chart or device it is may not be added to a file. Take it out, or move the decision into the plan (src/plan-*.js, src/device-profile.js). The baseline is never raised for it. The count reads the text: a comment or a string that names a case counts too.`);
    if (moved) lines.push(`MOVED (${count(moved, 'place')}): the lines they stand on left another file: a file renamed or split, or a helper put into another file. They are not new, and nothing is to be taken out for them. ${keeper}`);
    if (maybe.length) lines.push(`OR MOVED? (${maybe.join('; ')}) Places that only moved between files, a file renamed or split or a helper put into another file, are not new, and nothing is to be taken out for them. Which of these lines left another file could not be told from git. ${keeper}`);
    for (const o of v.over) {
      const told = o.told || (o.allowed ? 'none' : 'all'), shown = o.lines || byLine(o.places), n = shown.reduce((k, l) => k + l.n, 0);
      lines.push(`  - ${o.file}, ${o.kind}: ${count(o.now, 'place')}, ${o.allowed ? `the baseline allows ${o.allowed}` : o.named ? 'the baseline allows none' : 'and the baseline does not name the file: it may hold none'}`);
      if (told === 'none') lines.push(`      which of them are new could not be told (no earlier version of the file was found that holds as few):`);
      for (const l of shown.slice(0, LIST)) lines.push(`      line ${l.line}${l.n > 1 ? `, ${l.n} places` : ''} (${said(l.asks)}): ${l.text}`);
      if (shown.length > LIST) lines.push(`      and ${count(shown.length - LIST, 'more line')} (${tool} --why ${o.file})`);
      if (told === 'git') lines.push(o.since ? `      brought by \`${o.since.commit}\` ${o.since.subject}` : '      by a change that is not committed yet');
      if (o.moved) lines.push(`      ${o.moved === n ? (n === 1 ? 'it stands on a line that' : `all ${n} stand on lines that`) : o.moved === 1 ? `1 of these ${n} places stands on a line that` : `${o.moved} of these ${n} places stand on lines that`} left ${o.from.join(', ')}: moved, not new`);
      // (where git was asked and did not find a line leaving: the three ways a line that moved reads so, and what a lane
      //  does then. Said only where a file of the kind holds fewer than it may, for only such a file can have lost it)
      const rest = n - o.moved;
      if (rest > 0 && v.under.some((u) => u.kind === o.kind)) lines.push(`      ${o.moved ? `the other ${count(rest, 'place')}: git shows no line of ${rest === 1 ? 'it' : 'them'}` : 'git shows none of these lines'} leaving a file that now holds fewer than it may: by that ${rest === 1 ? 'it is' : 'they are'} new. A line that moved reads so where it was reworded on its way, or where it left its file in a commit before the one that brought it here (a move made in two commits, taken out first): a lane that moved one that way says so in its report, and from where, and the one who keeps the baseline deals it with --deal --all. It reads so too where the file it left took a new place in the same change: that place is then the new one`);
    }
  }
  if (v.under.length) {
    lines.push(v.over.length ? `fewer than allowed (${count(v.slack, 'place')}): a deal gives this room to the files the places went to; --tighten takes out what is left of it, and lowers nothing of a kind while a file is over in it`
      : `can be tightened (${count(v.slack, 'place')}), by the one who keeps ${baselinePath}: ${tool} --tighten lowers it to today's counts`);
    for (const u of v.under) lines.push(`  - ${u.file}, ${u.kind}: ${u.gone ? 'the file is gone' : u.plan ? 'the file is the plan\'s now' : count(u.now, 'place')}, the baseline allows ${u.allowed}`);
  }
  return lines;
}

/**
 * Each counted line of one file, for --why: a line to a line and kind, in the order they stand. `allowed` is the
 * file's line of the baseline, or null when it has none; `judged: false` says that no baseline was read.
 */
export function why(file, places, { allowed = null, judged = true } = {}) {
  const c = countsOf(places);
  const rows = KINDS.flatMap((kind) => byLine(places && places[kind]).map((l) => ({ kind, ...l }))).sort((x, y) => x.line - y.line || KINDS.indexOf(x.kind) - KINDS.indexOf(y.kind));
  const where = isPlan(file) ? 'the plan: counted against no one' : !judged ? '' : allowed ? `the baseline allows print ${allowed.print}, device ${allowed.device}, chart ${allowed.chart}` : c.all ? 'the baseline does not name it: it may hold none' : '';
  const lines = [`${file}: ${count(c.all, 'place')} on ${count(new Set(rows.map((r) => r.line)).size, 'line')} (print ${c.print}, device ${c.device}, chart ${c.chart})${where ? `; ${where}` : ''}`];
  for (const r of rows) lines.push(`${String(r.line).padStart(6)}  ${r.kind.padEnd(6)}  ${said(r.asks).padEnd(22)}  ${r.text}`);
  return lines;
}
