// The steps of every chapter and the progress maths built on them. Pure (no store, no DOM): stats.js, Share with Muse
// and the unit tests all read it from here, so there is exactly one definition of "how done is a chapter".
import { pct } from './util.js';

/**
 * The steps of every chapter, in order. `key` is what is saved in chapter.marks and must never change: 'read' and 'mtp'
 * are the keys of the older "Read" and "MTP / Qs" columns, so ticks made before the rename stay exactly where they were.
 */
export const STAGES = [
  { key: 'read', short: 'Lecture', name: 'PW lecture', does: 'Watch the Physics Wallah lecture (partly watched lectures count too)' },
  { key: 'notes', short: 'Notes', name: 'Notes', does: 'Complete notes in your notebook' },
  { key: 'r1', short: 'R1', name: 'Revision 1', does: 'Revise the lecture the same day' },
  { key: 'r2', short: 'R2', name: 'Revision 2', does: 'Revise it on the next study day' },
  { key: 'r3', short: 'R3', name: 'Revision 3', does: 'Weekly revision on your revision day (Settings), never on a rest day' },
  { key: 'mtp', short: 'Q bank', name: 'Question bank', does: 'Complete all the questions in the question bank' },
  { key: 'test', short: 'Test', name: 'Test', does: 'Weekly test' },
];

const sum = (list, fn) => list.reduce((acc, x) => acc + fn(x), 0);

/** Lectures watched in a chapter, 0-1. Half a lecture counts as half. */
export function lectureShare(chapter) {
  const list = chapter.lectures || [];
  return list.length ? sum(list, (l) => Math.min(100, Math.max(0, Number(l.watched) || 0))) / (100 * list.length) : 0;
}
/** Steps done in a chapter. Until "Lecture" is ticked, its step counts the share of lectures watched. */
export const marksDone = (chapter) => STAGES.filter(({ key }) => chapter.marks?.[key]).length + (chapter.marks?.read ? 0 : lectureShare(chapter));
export const paperPct = (paper) => pct(sum(paper.chapters, marksDone), paper.chapters.length * STAGES.length);
