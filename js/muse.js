// Share with Muse: decide what to share (collect) and how it reads (format). Pure: no store, no DOM, so node tests it.
//
// A share is   scope (which dates)  +  category toggles (which kinds of information).
// The toggles are the privacy control: mood, sleep, meals, personal notes, goals, habits and B.Com are OFF by default,
// and nothing outside the ticked categories ever reaches the preview, the clipboard or the file.
import { dayInfo, isHabitRestDay } from './dayType.js';
import { revisionList, plannedDate, REVISIONS } from './revision.js';
import { STAGES, paperPct, lectureShare } from './stages.js';
import { addDays, weekDays, daysBetween, fmt, fmtTime } from './util.js';

export const CATEGORIES = [
  ['schedule', 'Schedule (timed tasks)'], ['top', 'Top 3'], ['completed', 'Completed tasks'], ['pending', 'Pending tasks'],
  ['revisions', 'Revisions due and waiting'], ['progress', 'Chapter progress'], ['focus', 'Focus time'], ['habits', 'Habits'],
  ['bcom', 'B.Com exams'], ['goals', 'Goals'], ['mood', 'Mood & energy'], ['sleep', 'Sleep'], ['meals', 'Meals'], ['notes', 'Personal notes'],
];
const ON_BY_DEFAULT = ['schedule', 'top', 'completed', 'pending', 'revisions', 'progress', 'focus'];
export const defaultCats = () => Object.fromEntries(CATEGORIES.map(([k]) => [k, ON_BY_DEFAULT.includes(k)]));

const MAX_RANGE_DAYS = 31;
/**
 * `days(today, sel, weekStart)` = the dates to show as planner days.
 * `need`  = categories switched on automatically (the scope is pointless without them).
 * `only`  = for a focused share, the ONLY categories it can carry (the rest are ignored, not deleted from her saved choices).
 * `weekFocus` = add the 7-day focus summary (day scopes already show focus minutes per day).
 */
export const SCOPES = {
  today: { label: "Today's planner", days: (t) => [t], need: ['schedule', 'top'] },
  tomorrow: { label: "Tomorrow's planner", days: (t) => [addDays(t, 1)], need: ['schedule', 'top'] },
  week: { label: 'This week', days: (t, _, ws) => weekDays(t, ws), need: ['schedule'] },
  revisions: { label: 'Revision schedule', days: () => [], need: ['revisions'], only: ['revisions'] },
  progress: { label: 'Paper and chapter progress', days: () => [], need: ['progress'], only: ['progress'] },
  pending: { label: 'Pending tasks', days: () => [], need: ['pending'], only: ['pending'], allPending: true },
  summary: { label: 'Focus and habit summary', days: () => [], need: ['focus', 'habits'], only: ['focus', 'habits'], weekFocus: true },
  full: { label: 'Full progress summary', days: (t) => [t, addDays(t, 1)], need: ['schedule', 'top', 'pending', 'revisions', 'progress', 'focus'], allPending: true, weekFocus: true },
  custom: { label: 'Custom date range', days: (_, sel) => rangeDays(sel.from, sel.to), need: ['schedule'] },
};

function rangeDays(from, to) {
  if (!from || !to || to < from) return [];
  const n = Math.min(daysBetween(from, to), MAX_RANGE_DAYS - 1);
  return Array.from({ length: n + 1 }, (_, i) => addDays(from, i));
}

/** Fill in defaults, switch on what the scope needs, and repair a bad date range. Always returns a usable selection. */
export function normaliseSelection(sel = {}, today) {
  const scope = SCOPES[sel.scope] ? sel.scope : 'today';
  const cats = { ...defaultCats(), ...(sel.cats || {}) };
  for (const k of SCOPES[scope].need) cats[k] = true;
  const { only } = SCOPES[scope];
  const allowed = (k) => !only || only.includes(k);
  let { from, to } = sel;
  if (scope === 'custom' && !(from && to && to >= from)) { from = today; to = today; }
  return { scope, cats, allowed, from: from || today, to: to || today };
}

const task = (papers) => (t) => ({
  title: t.title, from: t.from || '', to: t.to || '', type: t.type || '', priority: t.priority || '',
  paper: papers.find((p) => p.id === t.paper)?.short || '', done: Boolean(t.done),
});
const byTime = (a, b) => (a.from || '~').localeCompare(b.from || '~');
const stageName = (key) => STAGES.find((s) => s.key === key)?.name ?? key;

function revisionItems(state, ctx, today) {
  const rows = revisionList(state.papers, ctx, today).map((r) => {
    const after = REVISIONS[REVISIONS.indexOf(r.stage) + 1];
    return {
      paper: r.paper.short, chapter: r.chapter.name, stage: stageName(r.stage), due: r.due, status: r.status === 'waiting' ? 'waiting' : r.status,
      next: after ? { stage: stageName(after), due: plannedDate(r.chapter, after, ctx) } : null,
    };
  });
  // After Revision 3 the chapter still owes a question bank and a test: show them so nothing is forgotten.
  const owed = state.papers.flatMap((p) => p.chapters
    .filter((c) => c.marks?.read && REVISIONS.every((s) => c.marks?.[s]))
    .flatMap((c) => ['mtp', 'test'].filter((s) => !c.marks?.[s]).map((s) => ({ paper: p.short, chapter: c.name, stage: stageName(s), due: '', status: 'to do', next: null }))));
  return [...rows, ...owed].slice(0, 60);
}

function progressItems(papers) {
  return papers.filter((p) => p.chapters.length).map((p) => ({
    paper: p.short, name: p.name, percent: paperPct(p),
    chapters: p.chapters.map((c) => ({
      name: c.name, done: STAGES.filter((s) => c.marks?.[s.key]).map((s) => s.name), lecturePct: Math.round(lectureShare(c) * 100),
      ...(c.weight && { priority: c.weight }), ...(c.confidence && { feels: c.confidence }),
      ...(c.qAttempted && { questions: `${c.qCorrect || 0}/${c.qAttempted} correct` }),
    })),
  }));
}

function focusSummary(state, today) {
  const window = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const days = window.map((date) => {
    const list = state.sessions.filter((s) => s.date === date);
    return { date, minutes: list.reduce((n, s) => n + s.minutes, 0), sessions: list.length };
  });
  const byPaper = state.papers.map((p) => ({ paper: p.short, minutes: state.sessions.filter((s) => window.includes(s.date) && s.paper === p.id).reduce((n, s) => n + s.minutes, 0) })).filter((x) => x.minutes);
  return { days, total: days.reduce((n, d) => n + d.minutes, 0), byPaper };
}

function habitSummary(state, ctx, today) {
  const window = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return state.habits.filter((h) => !h.paused).map((h) => {
    if (h.schedule === 'sunday') {
      const sundays = Array.from({ length: 28 }, (_, i) => addDays(today, -i)).filter((k) => new Date(`${k}T00:00`).getDay() === 0);
      return { name: h.name, done: sundays.filter((k) => h.days.includes(k)).length, of: sundays.length, window: 'last 4 Sundays' };
    }
    const eligible = window.filter((k) => !isHabitRestDay(k, ctx));
    return { name: h.name, done: eligible.filter((k) => h.days.includes(k)).length, of: eligible.length, window: 'last 7 days' };
  });
}

function dayBlock(state, ctx, key, cats) {
  const info = dayInfo(key, ctx);
  const all = state.tasks.filter((t) => t.date === key).map((t) => ({ ...task(state.papers)(t), event: Boolean(t.event) }));
  const mine = all.filter((t) => !t.event);
  const rec = state.days[key] || {};
  const block = { date: key, label: info.label, goalHours: info.goal };
  if (cats.top) block.top = state.tasks.filter((t) => t.date === key && t.top3).map(task(state.papers));
  if (cats.schedule) block.schedule = all.filter((t) => t.from).sort(byTime);
  if (cats.completed) block.completed = mine.filter((t) => t.done);
  if (cats.pending) block.pending = mine.filter((t) => !t.done);
  if (cats.focus) block.focusMinutes = state.sessions.filter((s) => s.date === key).reduce((n, s) => n + s.minutes, 0);
  if (cats.mood && rec.mood) block.mood = rec.mood;
  if (cats.mood && rec.energy) block.energy = rec.energy;
  if (cats.sleep && (rec.wake || rec.bed)) block.sleep = { wake: rec.wake || '', bed: rec.bed || '' };
  if (cats.meals && rec.meals && Object.values(rec.meals).some(Boolean)) block.meals = rec.meals;
  if (cats.notes && (rec.notes || rec.wins)) block.notes = { notes: rec.notes || '', wins: rec.wins || '' };
  return block;
}

/**
 * Everything the selection allows, as plain data. Keys for switched-off categories are simply absent.
 * @param state  the planner state (read only)   @param now  a Date
 */
export function collect(state, selection, now = new Date()) {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const sel = normaliseSelection(selection, today);
  const scope = SCOPES[sel.scope];
  const ctx = { profile: state.profile, occasions: state.occasions, papers: state.papers, bcom: state.bcom };
  const cats = Object.fromEntries(Object.entries(sel.cats).map(([k, on]) => [k, on && sel.allowed(k)]));
  const data = { app: 'CA Atelier', generated: now.toISOString(), scope: sel.scope, scopeLabel: scope.label, today, dayType: dayInfo(today, ctx).label };
  if (state.profile.name) data.name = state.profile.name;
  if (sel.scope === 'custom') data.range = { from: sel.from, to: sel.to };
  const plannerOn = ['schedule', 'top', 'completed', 'pending', 'focus', 'mood', 'sleep', 'meals', 'notes'].some((k) => cats[k]);
  const days = plannerOn ? scope.days(today, sel, state.profile.weekStart ?? 1) : [];
  if (days.length) data.days = days.map((k) => dayBlock(state, ctx, k, cats));
  if (cats.pending && scope.allPending) {
    data.allPending = state.tasks.filter((t) => !t.done && !t.event).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b))
      .slice(0, 80).map((t) => ({ date: t.date, ...task(state.papers)(t) }));
  }
  if (cats.revisions) data.revisions = revisionItems(state, ctx, today);
  if (cats.progress) data.progress = progressItems(state.papers);
  if (cats.focus && scope.weekFocus) data.focus = focusSummary(state, today);
  if (cats.habits) data.habits = habitSummary(state, ctx, today);
  if (cats.bcom) {
    data.bcom = (state.bcom.subjects || []).filter((s) => s.examDate && s.examDate >= today).sort((a, b) => a.examDate.localeCompare(b.examDate))
      .map((s) => ({ name: s.name, date: s.examDate, time: s.examTime || '', daysLeft: daysBetween(today, s.examDate),
        topicsRevisedPercent: s.topics?.length ? Math.round((s.topics.filter((t) => t.status === 'done').length / s.topics.length) * 100) : 0,
        openQuestions: (s.questions || []).filter((q) => !q.done).length }));
  }
  if (cats.goals) {
    data.goals = state.goals.filter((g) => !g.done).map((g) => ({ title: g.title, area: g.area, month: g.month || '', stepsDone: (g.steps || []).filter((s) => s.done).length, steps: (g.steps || []).length }));
  }
  return data;
}

// ---------- text ----------
const when = (key) => fmt(key, { weekday: 'short', day: 'numeric', month: 'short' });
const span = (t) => (t.from ? `${fmtTime(t.from)}${t.to ? `-${fmtTime(t.to)}` : ''}  ` : '');
const tag = (t) => [t.paper, t.priority && t.priority !== 'medium' ? t.priority : ''].filter(Boolean).join(', ');
const item = (t) => `${span(t)}${t.title}${tag(t) ? ` (${tag(t)})` : ''}`;
const bullets = (title, list, fmtItem = item) => (list?.length ? [`${title}:`, ...list.map((t) => `  - ${fmtItem(t)}`)] : []);
const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}` : `${min}m`);

function dayText(d) {
  const out = [`${when(d.date).toUpperCase()}  ${d.label}${d.goalHours ? ` (study goal ${d.goalHours}h)` : ' (no study target)'}`];
  out.push(...bullets('Top 3', d.top), ...bullets('Schedule', d.schedule), ...bullets('Completed', d.completed), ...bullets('Pending', d.pending));
  if (d.focusMinutes !== undefined) out.push(`Focus: ${d.focusMinutes ? hm(d.focusMinutes) : 'none yet'}`);
  if (d.mood) out.push(`Mood: ${d.mood}`);
  if (d.energy) out.push(`Energy: ${d.energy}`);
  if (d.sleep) out.push(`Sleep: ${d.sleep.bed ? `bed ${fmtTime(d.sleep.bed)}` : ''}${d.sleep.bed && d.sleep.wake ? ', ' : ''}${d.sleep.wake ? `woke ${fmtTime(d.sleep.wake)}` : ''}`);
  if (d.meals) out.push(`Meals: ${Object.entries(d.meals).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join('; ')}`);
  if (d.notes) out.push(...[d.notes.notes && `Notes: ${d.notes.notes}`, d.notes.wins && `Wins: ${d.notes.wins}`].filter(Boolean));
  return out;
}

const revLine = (r) => {
  const due = r.status === 'to do' ? 'not done yet' : r.status === 'today' ? 'due today' : r.status === 'waiting' ? `waiting, was due ${when(r.due)}` : `due ${when(r.due)}`;
  return `${r.paper} · ${r.chapter}: ${r.stage}, ${due}${r.next?.due ? `. Then ${r.next.stage} on ${when(r.next.due)}` : ''}`;
};

/** The human-readable summary she pastes into the chat with Muse. */
export function formatText(data) {
  const out = [`CA ATELIER  ·  ${data.scopeLabel}`, `Shared ${fmt(data.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${data.name ? `, by ${data.name}` : ''}. Today is: ${data.dayType}.`];
  if (data.range) out.push(`Dates: ${when(data.range.from)} to ${when(data.range.to)}`);
  for (const d of data.days || []) out.push('', ...dayText(d));
  if (data.allPending) out.push('', ...bullets('ALL PENDING TASKS', data.allPending, (t) => `${when(t.date)}  ${item(t)}`));
  if (data.revisions) out.push('', ...(data.revisions.length ? bullets('REVISION SCHEDULE', data.revisions, revLine) : ['REVISION SCHEDULE: nothing planned yet']));
  if (data.progress) {
    out.push('', 'CHAPTER PROGRESS:');
    for (const p of data.progress) {
      out.push(`  ${p.paper} ${p.name}: ${p.percent}%`);
      for (const c of p.chapters) {
        const bits = [c.done.length ? c.done.join(', ') : c.lecturePct ? `lectures ${c.lecturePct}%` : 'not started', c.priority === 'high' && 'high priority', c.feels && `feels ${c.feels}`, c.questions].filter(Boolean);
        out.push(`    - ${c.name}: ${bits.join('; ')}`);
      }
    }
  }
  if (data.focus) {
    out.push('', `FOCUS, LAST 7 DAYS: ${hm(data.focus.total)} in total`, ...data.focus.days.map((d) => `  ${when(d.date)}: ${d.minutes ? `${hm(d.minutes)} (${d.sessions} session${d.sessions === 1 ? '' : 's'})` : 'rest or none'}`));
    if (data.focus.byPaper.length) out.push(`  By paper: ${data.focus.byPaper.map((p) => `${p.paper} ${hm(p.minutes)}`).join(', ')}`);
  }
  if (data.habits) out.push('', ...bullets('HABITS', data.habits, (h) => `${h.name}: ${h.done}/${h.of} (${h.window})`));
  if (data.bcom) out.push('', ...(data.bcom.length ? bullets('B.COM EXAMS', data.bcom, (s) => `${s.name}: ${when(s.date)}${s.time ? ` at ${fmtTime(s.time)}` : ''}, in ${s.daysLeft} day${s.daysLeft === 1 ? '' : 's'}; ${s.topicsRevisedPercent}% topics revised; ${s.openQuestions} important question${s.openQuestions === 1 ? '' : 's'} open`) : ['B.COM EXAMS: none coming up']));
  if (data.goals) out.push('', ...bullets('GOALS', data.goals, (g) => `${g.title} (${g.area}${g.month ? `, ${g.month}` : ''})${g.steps ? `: ${g.stepsDone}/${g.steps} steps` : ''}`));
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
}

export const formatJson = (data) => JSON.stringify(data, null, 2);
