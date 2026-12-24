// The daily page supplies the section and its heading. Only the comparison
// fields below go into the tables, never the text of the notes.
import { fmtInt, longDate, POPS_CHANGED, shortDate } from './score.mjs';
import { cleanWithReading, pressureCounts, verdictPressure } from './verdicts.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const meters = new Map([['ghosts', 'Ghosts'], ['skips', 'Skips'], ['pops', 'Pops'], ['blur', 'Blur']]);
const meterName = ({ meter, popRule }) => (meters.get(meter) || esc(meter)) + (popRule ? ', new count' : '');
const outcomes = [
  ['hits', 'Hits', 'green'], ['misses', 'Misses', 'red'], ['overcounts', 'Overcounts', 'amber'],
  ['falseAlarms', 'False alarms', 'amber'],
  ['correctQuiet', 'Both quiet', 'green'], ['unknown', 'Unknown', 'few'],
];
const results = new Map([
  ['hit', 'Hit'], ['miss', 'Miss'], ['overcount', 'Overcount'], ['false-alarm', 'False alarm'], ['quiet', 'Both quiet'],
]);
const dates = days => days.map(d => esc(shortDate(d))).join(', ');
const plural = (n, word) => `${fmtInt(n)} ${word}${n === 1 ? '' : 's'}`;

function observation(row, unrecorded) {
  const source = row.basis === 'explicit' ? 'Your note' : row.basis === 'telemetry' ? 'Matched episode'
    : unrecorded.has(row.date) ? 'Unrecorded' : 'Unmeasured';
  const reading = row.outcome === 'overcount' ? 'Counted too many' :
    row.observed === true ? 'Flagged' : row.observed !== false ? 'Unknown' :
    row.basis === 'explicit' && row.expected ? 'Missed in whole or part' : 'Quiet';
  const play = row.meter === 'skips' && row.playSkips;
  const raw = play ? play.total : row.readings?.[row.meter];
  const unit = { ghosts: 'ghost frame', skips: 'skip', pops: 'pop' }[row.meter];
  let value = raw == null ? '' : '<br>Episode · ' + (unit ? plural(raw, unit) : esc(raw));
  if (play) {
    if (play.before == null) value += ' · timing relative to Play unknown';
    else {
      value += ' · ' + fmtInt(play.before) + ' before the first recorded Play start';
      value += play.eligible == null ? ' · count from that start unknown'
        : ' · ' + fmtInt(play.eligible) + ' counted at or after it';
    }
  }
  const f = row.meter === 'pops' && row.figure;
  const figure = f ? ' · ' + plural(f.alerts, 'figure alert') + ' saved' +
    (f.compared ? '' : ' · no confirmed comparison') + (f.incomplete ? ' · incomplete details' : '') : '';
  const verdict = row.expected === true ? 'Seen' : row.expected === false ? 'Absent' : 'Unknown';
  const build = row.build ? `Build <code>${esc(row.build)}</code>` : 'Build unknown';
  const episode = row.episodeId != null ? `<br>Episode #${esc(row.episodeId)}` : '';
  const pressure = verdictPressure(row);
  const peak = pressure === 'unknown' ? 'unknown' : row.cpuPeak;
  return `<tr>
<th scope="row">${esc(shortDate(row.date))}<br><code>${esc(row.id)}</code></th>
<td>${esc(row.device)}<br>${esc(row.view)}<br><span class="meta">${build}${episode}</span></td>
<td>${meterName(row)}<br>${verdict}</td>
<td>${reading}<br><span class="meta">${source}${value}${figure}</span></td>
<td><strong>${results.get(row.outcome) || 'Unknown'}</strong><br><span class="meta">CPU pressure · ${esc(peak)}</span></td>
</tr>`;
}

export function verdictTable(summary) {
  if (!summary) return '<p class="empty">No meter comparisons available.</p>';
  const { from, to, count, days, missingDays = [], missingTelemetryDays = [], groups = [], rows = [] } = summary;
  const coverage = [
    `${esc(longDate(from))} to ${esc(longDate(to))} · ${plural(days, 'day')} covered · ${plural(count, 'observation')}.`,
    missingDays.length && `Notes missing for ${dates(missingDays)}.`,
    missingTelemetryDays.length && `No archived telemetry for ${dates(missingTelemetryDays)}.`,
  ].filter(Boolean).join(' ');
  const period = `<p class="lede">${coverage}</p>`;
  if (!groups.length) return `${period}<p class="empty">No observations to compare in this period.</p>`;

  // Older summaries have no overcount column. Only show it when used.
  const totals = Object.fromEntries(outcomes.map(([key]) => [key, groups.reduce((sum, g) => sum + (g[key] ?? 0), 0)]));
  const columns = outcomes.filter(([key]) => key !== 'overcounts' || totals.overcounts);
  const counts = group => columns.map(([key, , color]) =>
    `<td class="c-${group[key] ? color : 'few'}">${fmtInt(group[key] ?? 0)}</td>`).join('');
  const agreed = totals.hits + totals.correctQuiet;
  const known = agreed + totals.misses + totals.overcounts + totals.falseAlarms;
  const overcountNote = totals.overcounts ? ' An overcount means you saw the fault less often than the meter reported.' : '';
  const headline = known
    ? `Notes and meters agreed in ${fmtInt(agreed)} of ${plural(known, 'comparison')}.`
    : 'No meter readings available for comparison.';
  const unrecorded = new Set(missingTelemetryDays);
  const measured = rows.filter(r => r.observed != null);
  const load = pressureCounts(measured);
  const clean = measured.filter(cleanWithReading);
  const controls = pressureCounts(clean);
  const controlNote = clean.length
    ? `Of ${plural(clean.length, 'clean picture report')} with a matched meter reading, ${fmtInt(controls.lower)} had nominal or fair pressure.`
    : 'No clean picture reports have a matched meter reading.';
  const pressureNote = measured.length ? `<p class="note-why"><strong>Peak system CPU pressure</strong> · ${fmtInt(load.lower)} nominal or fair · ${fmtInt(load.pressure)} serious or critical · ${fmtInt(load.unknown)} unknown.
${controlNote}${load.pressure ? ' Repeat a slowdown under lower pressure before attributing it to a build. The page itself can contribute to system load.' : ''}</p>` : '';
  const latest = rows.slice().sort((a, b) => b.date.localeCompare(a.date));
  const details = rows.length ? `<details class="more"><summary>Show ${plural(rows.length, 'observation')} and the evidence for each</summary>
<div class="scroll" tabindex="0" role="region" aria-label="Individual observations"><table class="grid" aria-label="Notes and meter readings" style="min-width:40em;overflow-wrap:normal">
<thead><tr><th scope="col">Note</th><th scope="col">Device and view</th><th scope="col">You saw</th><th scope="col">Meter</th><th scope="col">Result</th></tr></thead>
<tbody>${latest.map(row => observation(row, unrecorded)).join('\n')}</tbody></table></div></details>` : '';
  return `<p class="headline">${headline}</p>
${period}
${pressureNote}
<div class="scroll" tabindex="0" role="region" aria-label="By meter and print"><table class="grid" aria-label="Agreement by meter and print">
<thead><tr><th scope="col">Meter and print</th>${columns.map(([, label]) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
<tbody>${groups.map(g => `<tr><th scope="row">${meterName(g)}<br><span class="meta" style="overflow-wrap:anywhere">${esc(g.print)}</span></th>${counts(g)}</tr>`).join('\n')}</tbody>
<tfoot><tr><th scope="row">Total</th>${counts(totals)}</tr></tfoot></table></div>
<p class="note-why">These comparisons use an automatic reading of your notes. Your description of the meter takes priority, including undercounts. Otherwise the table uses the matched episode. A count there may come from a different moment in the gesture.${overcountNote} False alarms require a report of a clean picture. Unknown readings stay out of the agreement count. These notes mostly describe faults, so the counts cannot estimate overall accuracy. The report leaves ghost and pop thresholds unchanged.${groups.some(g => g.popRule) ? ' ' + POPS_CHANGED : ''}</p>
${details}`;
}
