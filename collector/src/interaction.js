// All episodes remain in the existing KPIs and tables. Both summary paths expose a second,
// interaction-only denominator using the same window and action list as the daily report.
import { addGrade, annotateAttended, ATTENDED_WINDOW_MS, newQuality } from '../../tools/jerk-daily/lib/interaction.mjs';
import { round2 } from './stats-ingest.js';

const empty = () => ({ episodes: 0, skips: 0, frames: 0, ...newQuality() });

function rates(counts) {
  const { frames, skips, gradedEpisodes, blurryEpisodes } = counts;
  return {
    windowMs: ATTENDED_WINDOW_MS,
    ...counts,
    skipRatePer1kFrames: frames > 0 ? round2(1000 * skips / frames) : null,
    blurryPct: gradedEpisodes > 0 ? round2(100 * blurryEpisodes / gradedEpisodes) : null,
  };
}

// The reference path receives decoded episodes. Annotate copies so the rest of the response is unchanged.
export function interactionFromEpisodes(episodes) {
  const list = Array.from(episodes, (ep) => ({
    ep, id: ep.id, ts: ep.ts, devId: ep.deviceId, app: ep.app, sess: ep.sessionId,
    act: ep.primaryAction, acts: ep.actions, reason: ep.reason, sleep: ep.ui?.idleSleep,
    focused: ep.ui?.focused, hidden: ep.ui?.hidden, framed: ep.ui?.framed,
  }));
  const counts = empty();
  for (const { attended, ep } of annotateAttended(list)) {
    if (!attended) continue;
    counts.episodes++;
    counts.skips += ep.skips;
    counts.frames += ep.frames;
    if (ep.frames > 0 && ep.fidGradeReported !== false) addGrade(counts, ep.fidWorstGrade || ep.fidGrade);
  }
  return rates(counts);
}

// Fold every SQL group before the dashboard's session limit is applied.
export function interactionFromSessions(rows) {
  const counts = empty();
  for (const r of rows) {
    counts.episodes += r.input_episodes || 0;
    counts.skips += r.input_skips || 0;
    counts.frames += r.input_frames || 0;
    counts.gradedEpisodes += r.input_graded || 0;
    counts.softEpisodes += r.input_soft || 0;
    counts.blurryEpisodes += r.input_blurry || 0;
  }
  return rates(counts);
}
