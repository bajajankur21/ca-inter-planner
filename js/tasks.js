// Task domain + the task UI every page shares (row, chip, add/edit form, actions).
import { store } from './store.js';
import { esc, fmt, fmtTime, plusHour, icon, field, openModal, closeModal, onAction, onChange, toast, undoToast, todayKey, uid } from './util.js';
import { endOf, isOverdue, minutesOf, timeAfter } from './schedule.js';
import { pickerHtml, fillForm, markUsed, addLibraryItem } from './library.js';
import { moveToTrash } from './trash.js';

export const PRIORITIES = [['highest', 'Highest'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']];
const RANK = Object.fromEntries(PRIORITIES.map(([k], i) => [k, i]));
/** Task categories. Older tasks may carry a retired one ('Practice / MTP' ...): it stays valid and selectable on that task. */
export const TYPES = ['Study', 'Lecture', 'Revision', 'Question bank', 'Test', 'B.Com', 'Health', 'Personal', 'Family', 'Skill', 'Content', 'Event'];
const LEGACY_STUDY = ['Practice / MTP', 'Mock test', 'Class / lecture'];
const CA_STUDY = new Set(['Study', 'Lecture', 'Revision', 'Question bank', 'Test', ...LEGACY_STUDY]);
/** CA study work: these go quiet on rest, no-study and exam days. B.Com, health, family... keep their reminders. */
export const isStudyTask = (t) => !t.type || CA_STUDY.has(t.type);
export const typeChoices = (current) => [...TYPES, ...(current && !TYPES.includes(current) ? [current] : [])].map((x) => [x, x]);

export const byTime = (a, b) => (a.from || '~').localeCompare(b.from || '~') || RANK[a.priority] - RANK[b.priority];
export const byPriority = (a, b) => RANK[a.priority] - RANK[b.priority] || byTime(a, b);
export const tasksOn = (key) => store.state.tasks.filter((t) => t.date === key).sort(byTime);
export const tasksIn = (from, to) => store.state.tasks.filter((t) => t.date >= from && t.date <= to).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b));
export const doneCount = (list) => list.filter((t) => t.done).length;
export const paperShort = (id) => store.state.papers.find((p) => p.id === id)?.short ?? '';
/** Unfinished tasks past their end time, oldest first. A view, never a copy: rescheduling moves the same task. */
export const overdueTasks = (now = Date.now()) => store.state.tasks.filter((t) => isOverdue(t, now)).sort((a, b) => endOf(a) - endOf(b));

const OVERDUE_SHOWN = 5;
/** Dashboard card (every day mode). Only appears when something is overdue, so a clear day keeps the usual dashboard. */
export function overdueCard() {
  const list = overdueTasks();
  if (!list.length) return '';
  const more = list.length - OVERDUE_SHOWN;
  return `<div class="card s12 overdue-card"><div class="spread"><h3>Overdue &amp; pending <span class="count">${list.length}</span></h3>
      <div class="row"><button class="btn" data-act="carry-overdue">Move all to next study day</button>
      <button class="btn" data-act="show-overdue">${more > 0 ? `See all ${list.length}` : 'Open in tracker'}</button></div></div>
    <p class="muted">Still waiting for you. Tick it when it is done, or move it to a new time.</p>
    <div class="list">${list.slice(0, OVERDUE_SHOWN).map((t) => taskRow(t, { showDate: true, reschedule: true })).join('')}</div>
  </div>`;
}

const timeRange = (t) => (t.from ? `${fmtTime(t.from)}${t.to ? ` - ${fmtTime(t.to)}` : ''}` : '');
const flags = (t) =>
  `${t.top3 ? `<span class="flag" title="Top 3 priority">${icon('star', 'Top 3')}</span>` : ''}${t.event ? `<span class="flag" title="Event">${icon('pin', 'Event')}</span>` : ''}`;

export function taskRow(t, { showDate = false, reschedule = false } = {}) {
  return `<div class="item prio-${esc(t.priority)}${t.done ? ' done' : ''}">
    <input type="checkbox" data-change="task-toggle" data-id="${esc(t.id)}" ${t.done ? 'checked' : ''} aria-label="Done: ${esc(t.title)}">
    <span class="dot" title="${esc(t.priority)} priority"></span>
    ${t.from ? `<span class="time">${timeRange(t)}</span>` : ''}
    <button class="grow linklike" data-act="task-edit" data-id="${esc(t.id)}">${esc(t.title)}</button>
    ${flags(t)}
    ${t.paper ? `<span class="tag">${esc(paperShort(t.paper))}</span>` : ''}
    ${t.notes ? `<span class="flag" title="${esc(t.notes)}">${icon('edit', 'Has notes')}</span>` : ''}
    ${t.remind === false && t.from ? `<span class="flag" title="Reminders off">${icon('moon', 'Reminders off')}</span>` : ''}
    ${showDate ? `<span class="tag">${fmt(t.date, { day: 'numeric', month: 'short' })}</span>` : ''}
    ${reschedule ? `<button class="btn small" data-act="task-reschedule" data-id="${esc(t.id)}">Reschedule</button>` : ''}
    <button class="icon-btn" data-act="task-del" data-id="${esc(t.id)}" aria-label="Delete ${esc(t.title)}">${icon('x')}</button>
  </div>`;
}

export const taskChip = (t) =>
  `<button class="chip prio-${esc(t.priority)}${t.done ? ' done' : ''}" data-act="task-edit" data-id="${esc(t.id)}" title="${esc(`${timeRange(t)} ${t.title}`.trim())}">${t.done ? icon('check') : ''}${t.event ? icon('pin') : ''}<span>${esc(t.title)}</span></button>`;

export const addTaskBtn = (date, from = '', label = 'Add task') =>
  `<button class="icon-btn add" data-act="task-new" data-date="${esc(date)}" data-from="${esc(from)}" aria-label="${esc(label)}">${icon('plus')}</button>`;

export function openTaskForm(prefill = {}) {
  const existing = prefill.id ? store.state.tasks.find((t) => t.id === prefill.id) : null;
  const t = { date: todayKey(), from: '', to: '', title: '', priority: 'medium', type: 'Study', paper: '', top3: false, event: false, skill: '',
    duration: '', notes: '', remind: true, libId: '', ...existing, ...prefill };
  const papers = [['', 'No paper'], ...store.state.papers.map((p) => [p.id, `${p.short} - ${p.name}`])];
  const body = `
    ${existing ? '' : pickerHtml()}
    ${field({ label: 'Task', name: 'title', value: t.title, required: true, placeholder: 'e.g. PW lecture 4: AS 2 Inventories' })}
    <div class="form2">
      ${field({ label: 'Date', name: 'date', type: 'date', value: t.date, required: true })}
      ${field({ label: 'Priority', name: 'priority', type: 'select', value: t.priority, choices: PRIORITIES })}
      ${field({ label: 'From', name: 'from', type: 'time', value: t.from })}
      ${field({ label: 'To', name: 'to', type: 'time', value: t.to })}
      ${field({ label: 'Duration (minutes)', name: 'duration', type: 'number', value: t.duration || '', attrs: 'min="0" max="720"', placeholder: 'e.g. 90' })}
      ${field({ label: 'Category', name: 'type', type: 'select', value: t.type, choices: typeChoices(t.type) })}
      ${field({ label: 'Paper / subject', name: 'paper', type: 'select', value: t.paper, choices: papers })}
    </div>
    ${field({ label: 'Notes', name: 'notes', type: 'textarea', value: t.notes, placeholder: 'Optional: questions to do, page numbers...', attrs: 'rows="2"' })}
    <div class="row">
      ${field({ label: 'Top 3 priority of the day', name: 'top3', type: 'checkbox', value: t.top3 })}
      ${field({ label: 'Show as event on calendar', name: 'event', type: 'checkbox', value: t.event })}
      ${field({ label: 'Remind me (timed tasks)', name: 'remind', type: 'checkbox', value: t.remind !== false })}
      ${existing ? '' : field({ label: 'Save to my task library', name: 'saveLib', type: 'checkbox', value: false })}
    </div>
    <p class="muted small">With a start time and a duration, the end time fills itself in.</p>
    <input type="hidden" name="skill" value="${esc(t.skill)}"><input type="hidden" name="libId" value="${esc(t.libId)}">`;
  const extra = existing ? `<button type="button" class="btn left" data-act="task-del" data-id="${esc(existing.id)}">Delete</button>` : '';
  openModal(existing ? 'Edit task' : 'New task', body, (data) => {
    const clean = normaliseTask({ ...data, remind: Boolean(data.remind) });
    if (!clean.title) return false;
    if (clean.from && clean.to && clean.to < clean.from) {
      toast('End time is before the start time.');
      return false;
    }
    if (existing) updateTask(existing.id, clean);
    else addTask(clean);
    if (clean.libId) markUsed(clean.libId);
    if (data.saveLib && !existing) addLibraryItem(clean);
    const top3Count = store.state.tasks.filter((x) => x.date === clean.date && x.top3).length;
    toast(top3Count > 3 ? `Saved. That day has ${top3Count} "top 3" tasks, maybe trim it?` : existing ? 'Task updated' : data.saveLib ? 'Added, and saved to your task library.' : 'Added. It now shows on every page.');
  }, { extra });
}

/** Deleting goes through the trash: Undo right away, or restore it from Settings for 30 days. */
export const deleteTask = (id) => moveToTrash('task', id);

/** Edit a task. A new date or time drops any snooze from the old schedule (its reminders re-arm from the new one). */
export function updateTask(id, patch) {
  store.update((s) => {
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return;
    const moved = ['date', 'from', 'to'].some((k) => k in patch && patch[k] !== t[k]);
    Object.assign(t, patch, moved ? { snooze: null } : {});
  });
}

/** Done or not, from any page, the overdue card or a reminder. Finishing stops its remaining reminders. */
export const setDone = (id, done) => updateTask(id, { done, doneAt: done ? Date.now() : 0, ...(done && { snooze: null }) });

export function openReschedule(id) {
  const t = store.state.tasks.find((x) => x.id === id);
  if (!t) return;
  const today = todayKey();
  const body = `<p class="muted">${esc(t.title)}</p>
    <div class="form2">
      ${field({ label: 'New date', name: 'date', type: 'date', value: t.date < today ? today : t.date, required: true })}
      <span></span>
      ${field({ label: 'From', name: 'from', type: 'time', value: t.from })}
      ${field({ label: 'To', name: 'to', type: 'time', value: t.to })}
    </div>`;
  openModal('Reschedule task', body, (d) => {
    const patch = { date: d.date, from: d.from || '', to: d.to || '' };
    const problem = patch.from && patch.to && patch.to < patch.from ? 'End time is before the start time.'
      : endOf(patch) <= Date.now() ? 'That time has already passed. Pick a later one.' : '';
    if (problem) {
      toast(problem);
      return false;
    }
    updateTask(id, patch);
    toast(`Moved to ${fmt(patch.date, { weekday: 'short', day: 'numeric', month: 'short' })}${patch.from ? ` at ${fmtTime(patch.from)}` : ''}. Reminders updated.`);
  }, { submitLabel: 'Reschedule' });
}

/** The one place that knows what a task looks like. Start + duration fills the end; start + end sets the duration. */
export function normaliseTask(f) {
  const from = f.from || '';
  let duration = Math.max(0, Math.round(Number(f.duration) || 0));
  const to = f.to || (from && duration ? timeAfter(from, duration) : '');
  if (from && to && to >= from) duration = minutesOf(to) - minutesOf(from);
  return {
    title: String(f.title || '').trim(), date: f.date || todayKey(), from, to,
    priority: RANK[f.priority] === undefined ? 'medium' : f.priority, type: f.type || 'Study', paper: f.paper || '',
    top3: Boolean(f.top3), event: Boolean(f.event), skill: f.skill || '',
    duration, notes: String(f.notes || ''), remind: f.remind !== false, libId: f.libId || '', chapter: f.chapter || '',
  };
}

export function addTask(fields) {
  const task = { id: uid(), done: false, ...normaliseTask(fields) };
  if (task.title) store.update((s) => s.tasks.push(task));
  return task;
}

onChange('task-toggle', (el) => {
  setDone(el.dataset.id, el.checked);
  if (el.checked) undoToast('Done. Nice one.', () => setDone(el.dataset.id, false));
});
onChange('task-flag', (el) => {
  if (el.dataset.flag === 'done') return setDone(el.dataset.id, el.checked);
  return updateTask(el.dataset.id, { [el.dataset.flag]: el.type === 'checkbox' ? el.checked : el.value });
});
onAction('task-reschedule', (el) => openReschedule(el.dataset.id));
onAction('lib-pick', (el) => fillForm(el.closest('form'), el.dataset.id));
onAction('task-edit', (el) => openTaskForm({ id: el.dataset.id }));
onAction('task-new', (el) => {
  const { date, from } = el.dataset;
  openTaskForm({ ...(date && { date }), ...(from && { from, to: plusHour(from) }) });
});
onAction('task-del', (el) => {
  if (!document.getElementById('modalbg').hidden) closeModal();
  deleteTask(el.dataset.id);
});
