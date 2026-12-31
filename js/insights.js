// Analytics maths, pure (no DOM, no store) so it is unit tested in node. The page is js/pages/analytics.js.
import { DAY } from './dayType.js';

const REVISIONS = ['r1', 'r2', 'r3'];
const MIN_SLEEP = 3 * 60;   // shorter or longer than this is a typo (or a nap), not a night
const MAX_SLEEP = 14 * 60;
export const NEGLECT_DAYS = 14;

const minutesOf = (hhmm) => {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};

/**
 * Hours slept from a bed time to the next wake-up. Bed after midnight (before noon) counts as that same night.
 * null when either time is missing or the result is not a believable night's sleep.
 */
export function sleepHours(bed, wake) {
  let b = minutesOf(bed);
  const w = minutesOf(wake);
  if (b === null || w === null) return null;
  if (b < 12 * 60) b += 24 * 60;
  const slept = w + 24 * 60 - b;
  return slept >= MIN_SLEEP && slept <= MAX_SLEEP ? Math.round((slept / 60) * 10) / 10 : null;
}

/** Average sleep over consecutive days: bed time on day d, wake time on day d+1. */
export function averageSleep(dates, days) {
  const nights = dates.slice(0, -1).map((d, i) => sleepHours(days[d]?.bed, days[dates[i + 1]]?.wake)).filter((h) => h !== null);
  return nights.length ? { hours: Math.round((nights.reduce((a, b) => a + b, 0) / nights.length) * 10) / 10, nights: nights.length } : null;
}

/**
 * Study consistency judged by each day's own goal: Saturdays against the light goal, rest days (Sunday, no-study
 * occasions, exams) left out entirely. Each day: 'goal' (met), 'some' (studied, short of goal), 'none', 'rest'.
 */
export function consistency(dates, infoOf, focusMinutes) {
  const marks = dates.map((date) => {
    const info = infoOf(date);
    const mins = focusMinutes(date);
    const status = info.goal <= 0 ? 'rest' : mins >= info.goal * 60 ? 'goal' : mins > 0 ? 'some' : 'none';
    return { date, status, saturday: info.type === DAY.SATURDAY, goal: info.goal, mins };
  });
  const study = marks.filter((m) => m.status !== 'rest');
  const sats = marks.filter((m) => m.saturday);
  return {
    marks,
    onGoal: study.filter((m) => m.status === 'goal').length,
    studyDays: study.length,
    satOnGoal: sats.filter((m) => m.status === 'goal').length,
    saturdays: sats.length,
    rest: marks.length - study.length,
  };
}

/** Focus minutes per paper over the given sessions, and the papers with none (that still have work left). */
export function subjectBalance(papers, sessions) {
  const rows = papers.map((p) => ({ paper: p, minutes: sessions.filter((s) => s.paper === p.id).reduce((a, s) => a + s.minutes, 0) }));
  const finished = (p) => p.chapters.length > 0 && p.chapters.every((c) => c.marks?.test);
  return { rows, neglected: rows.filter((r) => !r.minutes && !finished(r.paper)).map((r) => r.paper) };
}

/** Question bank totals, lectures fully watched, and revisions done out of those started (lecture done). */
export function effort(papers) {
  const chapters = papers.flatMap((p) => p.chapters);
  const lectures = chapters.flatMap((c) => c.lectures || []);
  const started = chapters.filter((c) => c.marks?.read);
  const revDone = started.reduce((n, c) => n + REVISIONS.filter((r) => c.marks?.[r]).length, 0);
  return {
    attempted: chapters.reduce((n, c) => n + (Number(c.qAttempted) || 0), 0),
    correct: chapters.reduce((n, c) => n + (Number(c.qCorrect) || 0), 0),
    lecturesDone: lectures.filter((l) => l.watched >= 100).length,
    lectures: lectures.length,
    revDone,
    revPossible: started.length * REVISIONS.length,
  };
}

/** How often each value of a day field (mood, energy) was picked, most common first. */
export function tally(dates, days, field) {
  const counts = {};
  dates.forEach((d) => { const v = days[d]?.[field]; if (v) counts[v] = (counts[v] || 0) + 1; });
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}
