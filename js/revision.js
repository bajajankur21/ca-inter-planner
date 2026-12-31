// When each revision of a chapter is due. Pure (no DOM, no store): node unit-tests it.
//
//   Revision 1: the day of the lecture.          Revision 2: the next study day after Revision 1.
//   Revision 3: the weekly revision day (Saturday or Monday, Settings) after Revision 2.
// Every date is moved to the next study day, so a revision never lands on Sunday rest, a no-study occasion,
// an exam day or a paused B.Com run-up. Only the earliest unfinished revision of a chapter is due at a time.
// The anchor is the date she ticked "Lecture" (chapter.markDates.read). A date she picked herself (chapter.revDue)
// always wins: she moved it on purpose.
import { nextStudyDay } from './dayType.js';

export const REVISIONS = ['r1', 'r2', 'r3'];
const WEEKDAY = { saturday: 6, monday: 1 };

const shiftKey = (key, n) => {
  const d = new Date(`${key}T00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const weekday = (key) => new Date(`${key}T00:00`).getDay();

/** First date strictly after `key` that falls on `day` (0-6). */
function nextWeekday(key, day) {
  let k = shiftKey(key, 1);
  while (weekday(k) !== day) k = shiftKey(k, 1);
  return k;
}

/** The planned date of one revision, ignoring whether it is done. null without a lecture date. */
export function plannedDate(chapter, stage, ctx) {
  const lecture = chapter.markDates?.read;
  if (!lecture) return null;
  const moved = chapter.revDue?.[stage];
  if (moved) return moved;
  // Each step counts from the day the previous one was actually done, else from when it was planned.
  const doneOr = (s) => chapter.markDates?.[s] || plannedDate(chapter, s, ctx);
  if (stage === 'r1') return nextStudyDay(lecture, ctx);
  if (stage === 'r2') return nextStudyDay(doneOr('r1'), ctx, { after: true });
  if (stage === 'r3') {
    const day = WEEKDAY[ctx.profile?.revisionDay] ?? WEEKDAY.saturday;
    return nextStudyDay(nextWeekday(doneOr('r2'), day), ctx);
  }
  return null;
}

/** The revision this chapter is waiting for: {stage, due} or null (no lecture yet, or all three done). */
export function nextRevision(chapter, ctx) {
  if (!chapter.marks?.read || !chapter.markDates?.read) return null;
  const stage = REVISIONS.find((s) => !chapter.marks?.[s]);
  return stage ? { stage, due: plannedDate(chapter, stage, ctx) } : null;
}

/**
 * Every chapter's next revision, soonest first.
 * status: 'waiting' (date passed, not done yet), 'today', or 'upcoming'.
 */
export function revisionList(papers, ctx, today) {
  const list = [];
  for (const paper of papers) {
    for (const chapter of paper.chapters) {
      const next = nextRevision(chapter, ctx);
      if (!next?.due) continue;
      const status = next.due < today ? 'waiting' : next.due === today ? 'today' : 'upcoming';
      list.push({ paper, chapter, ...next, status });
    }
  }
  return list.sort((a, b) => a.due.localeCompare(b.due));
}
