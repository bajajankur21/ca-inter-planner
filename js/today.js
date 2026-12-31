// Pure rules for the dashboard's "what now" cards: next task, restart plan, carry-forward, first-time checklist.
// No DOM, no store (node unit-tests it). Times are local: 'YYYY-MM-DD' + 'HH:MM'.
import { minutesOf } from './schedule.js';
import { addDays } from './util.js';

const RANK = { highest: 0, high: 1, medium: 2, low: 3 };
const byPriority = (a, b) => (RANK[a.priority] ?? 2) - (RANK[b.priority] ?? 2);
const pending = (t) => !t.done && !t.event;

/**
 * The task she should look at now: the timed task in progress or coming up next, else the best untimed one.
 * @returns {{task, when: 'now'|'next'|'anytime'} | null}
 */
export function nextTaskOf(tasks, key, nowMinutes) {
  const today = tasks.filter((t) => t.date === key && pending(t));
  const timed = today.filter((t) => t.from).sort((a, b) => a.from.localeCompare(b.from));
  const end = (t) => minutesOf(t.to || t.from);
  const current = timed.find((t) => minutesOf(t.from) <= nowMinutes && end(t) > nowMinutes);
  if (current) return { task: current, when: 'now' };
  const upcoming = timed.find((t) => minutesOf(t.from) > nowMinutes);
  if (upcoming) return { task: upcoming, when: 'next' };
  const anytime = today.filter((t) => !t.from).sort((a, b) => Number(Boolean(b.top3)) - Number(Boolean(a.top3)) || byPriority(a, b))[0];
  return anytime ? { task: anytime, when: 'anytime' } : null;
}

/** Everything still open on or before `key`, minus the tasks she wants to keep where they are. */
export const carryTargets = (tasks, key, keepIds = []) => tasks.filter((t) => pending(t) && t.date <= key && !keepIds.includes(t.id));

/**
 * The smallest day worth having: one Top 1 task, one 25 minute focus session, one small revision or question-bank task.
 * @param revisions  due revisions (revision.js list rows), soonest first
 */
export function restartPlan(tasks, key, revisions = []) {
  const open = tasks.filter((t) => pending(t) && t.date <= key);
  const top1 = [...open].sort((a, b) => Number(Boolean(b.top3)) - Number(Boolean(a.top3)) || byPriority(a, b) || a.date.localeCompare(b.date))[0] ?? null;
  const smallTask = open.find((t) => t.id !== top1?.id && ['Revision', 'Question bank'].includes(t.type)) ?? null;
  const revision = smallTask ? null : revisions[0] ?? null;
  return { top1, focusMinutes: 25, smallTask, revision };
}

/** First-time setup steps, each {id, label, done, href}. Done is read from her data, so nothing can drift. */
export function setupSteps(state, tomorrow) {
  const { profile, papers, library, habits, tasks } = state;
  return [
    { id: 'name', label: 'Add your name', done: Boolean(profile.name), href: '#settings' },
    { id: 'attempt', label: 'Set your CA attempt and exam date', done: Boolean(profile.attempt && profile.examDate), href: '#settings' },
    { id: 'chapters', label: 'Add your chapters', done: papers.some((p) => p.chapters.length), href: '#study' },
    { id: 'library', label: 'Create your task library', done: library.length > 0, href: '#library' },
    { id: 'habits', label: 'Add a few habits', done: habits.length > 0, href: '#habits' },
    { id: 'tomorrow', label: 'Plan tomorrow', done: tasks.some((t) => t.date === tomorrow), href: '#daily' },
  ];
}

/**
 * Weekly planning happens on Saturday evening (from 4 PM) or Monday morning (before 1 PM), never on Sunday, which
 * is rest. Returns the Monday that starts the week to plan, or '' outside those windows.
 * @param {string} today 'YYYY-MM-DD'  @param {number} weekday 0 = Sunday  @param {number} hour 0-23
 */
export function planningWeekStart(today, weekday, hour) {
  if (weekday === 6 && hour >= 16) return addDays(today, 2);
  if (weekday === 1 && hour < 13) return today;
  return '';
}
