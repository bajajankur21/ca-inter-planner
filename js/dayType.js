// What kind of day a date is, decided in ONE place. Every page, the study goal, reminders, revision scheduling and
// habit streaks read this, so they can never disagree. Pure: no DOM, no store; node unit-tests it.
//
// Priority (first match wins):  Exam  >  Occasion  >  Sunday rest  >  B.Com exam window  >  Saturday light  >  Normal
// A "normal day" occasion beats Sunday on purpose: it is how she says "I want to study on this Sunday".
import { dayMode, SATURDAY, SUNDAY } from './dayMode.js';

export const DAY = Object.freeze({
  EXAM: 'exam',
  OFF: 'occasion-off',          // occasion, no study
  OCC_LIGHT: 'occasion-light',  // occasion, light study
  OCC_NORMAL: 'occasion-normal',// occasion, but a normal study day (even on a Sunday)
  SUNDAY: 'sunday',             // rest day
  BCOM: 'bcom-window',          // the days just before a B.Com exam: CA study light or paused
  SATURDAY: 'saturday',         // light study day
  NORMAL: 'normal',
});

export const OCCASION_STUDY = Object.freeze({ OFF: 'off', LIGHT: 'light', NORMAL: 'normal' });
const OCCASION_RANK = { off: 0, light: 1, normal: 2 }; // two occasions on one day: the quieter one wins

/** The occasion that sets a day's study level, or null. */
export function pickOccasion(occasions, key) {
  const list = (occasions || []).filter((o) => o.date === key);
  return list.sort((a, b) => (OCCASION_RANK[a.study] ?? 0) - (OCCASION_RANK[b.study] ?? 0))[0] ?? null;
}

const shiftKey = (key, n) => {
  const d = new Date(`${key}T00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Exams on a day: CA papers with an exam date, B.Com subjects with an exam date, and the CA exam start date. */
export function examsOn(key, { profile = {}, papers = [], bcom = {} } = {}) {
  const ca = papers.filter((p) => p.examDate === key).map((p) => ({ kind: 'ca', id: p.id, name: `${p.short} ${p.name}`, time: p.examTime || '' }));
  const uni = (bcom.subjects || []).filter((s) => s.examDate === key).map((s) => ({ kind: 'bcom', id: s.id, name: `B.Com ${s.name}`, time: s.examTime || '' }));
  const start = !ca.length && profile.examDate === key ? [{ kind: 'ca', id: '', name: 'CA Inter exam', time: '' }] : [];
  return [...ca, ...start, ...uni];
}

/** The B.Com exam whose run-up window contains this day (the `bcomLeadDays` days before it), or null. */
export function bcomExamAhead(key, { profile = {}, bcom = {} } = {}) {
  const lead = Math.max(0, Number(profile.bcomLeadDays ?? 2));
  if (!lead) return null;
  const until = shiftKey(key, lead);
  return (bcom.subjects || []).filter((s) => s.examDate && s.examDate > key && s.examDate <= until)
    .sort((a, b) => a.examDate.localeCompare(b.examDate))[0] ?? null;
}

/**
 * Everything the app needs to know about one day.
 * @returns {{type, goal:number, studyOff:boolean, light:boolean, label:string, occasion, exams:Array, bcomExam}}
 *   goal      study-hour target (0 = no target)
 *   studyOff  no study pressure at all: no study reminders, no revision due, no target
 *   light     a light study day (Saturday, light occasion, B.Com window in light mode)
 */
export function dayInfo(key, ctx = {}) {
  const profile = ctx.profile || {};
  const daily = Number(profile.dailyGoalHours ?? 6);
  const lightGoal = Math.min(daily, Number(profile.saturdayGoalHours ?? 2));
  const base = { occasion: null, exams: [], bcomExam: null };
  const day = (type, goal, label, extra = {}) => ({ ...base, type, goal, studyOff: goal === 0, light: goal > 0 && goal < daily, label, ...extra });

  const exams = examsOn(key, ctx);
  if (exams.length) return day(DAY.EXAM, 0, 'Exam day', { exams });

  const occasion = pickOccasion(ctx.occasions, key);
  if (occasion) {
    if (occasion.study === OCCASION_STUDY.NORMAL) return day(DAY.OCC_NORMAL, daily, `${occasion.name}: normal study day`, { occasion });
    if (occasion.study === OCCASION_STUDY.LIGHT) return day(DAY.OCC_LIGHT, lightGoal, `${occasion.name}: light study day`, { occasion });
    return day(DAY.OFF, 0, `${occasion.name}: no study day`, { occasion });
  }

  const mode = dayMode(key);
  if (mode === SUNDAY && profile.sundayRest !== false) return day(DAY.SUNDAY, 0, 'Rest day');

  const usual = mode === SATURDAY ? lightGoal : daily;
  const bcomExam = bcomExamAhead(key, ctx);
  if (bcomExam) {
    const goal = profile.bcomMode === 'pause' ? 0 : Math.min(usual, lightGoal);
    return day(DAY.BCOM, goal, `B.Com ${bcomExam.name} coming up: CA ${goal ? 'light' : 'paused'}`, { bcomExam });
  }
  if (mode === SATURDAY) return day(DAY.SATURDAY, lightGoal, 'Light day');
  return day(DAY.NORMAL, daily, 'Study day');
}

/** First day on or after `from` that is not a no-study day. Gives up after 60 days and returns `from`. */
export function nextStudyDay(from, ctx, { after = false } = {}) {
  let key = after ? shiftKey(from, 1) : from;
  for (let i = 0; i < 60; i++, key = shiftKey(key, 1)) if (!dayInfo(key, ctx).studyOff) return key;
  return from;
}

/** Habit streaks and percentages skip these days: an unticked rest, occasion or exam day is never a miss. */
export function isHabitRestDay(key, ctx) {
  if (dayMode(key) === SUNDAY) return true;
  return Boolean(pickOccasion(ctx.occasions, key)) || examsOn(key, ctx).length > 0;
}
