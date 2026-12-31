// Dashboard "what now" cards: Next task (with Start focus), Restart mode, first-time checklist, carry-forward.
// Rules are in today.js; this file reads the store, draws, and wires the buttons. Wording stays supportive:
// nothing here says missed, failed or overdue-with-guilt.
import { store } from './store.js';
import { esc, fmt, fmtTime, todayKey, addDays, icon, onAction, toast, plural, openModal } from './util.js';
import * as timer from './focusTimer.js';
import { go } from './router.js';
import { nextTaskOf, carryTargets, restartPlan, setupSteps, planningWeekStart } from './today.js';
import { shareButton } from './museUi.js';
import { dayInfoFor, studyDayFrom, revisionBuckets } from './stats.js';
import { isStudyTask, overdueTasks, setDone } from './tasks.js';
import { undoable } from './trash.js';

const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const stageName = { r1: 'Revision 1', r2: 'Revision 2', r3: 'Revision 3' };

const dayPill = (info) => `<span class="tag day-pill day-${esc(info.type)}">${esc(info.label)}</span>`;

// ---------- next task ----------
export function nextTaskCard() {
  const today = todayKey();
  const info = dayInfoFor(today);
  const restart = store.state.days[today]?.restart;
  if (restart) return restartCard(restart, today, info);
  const next = nextTaskOf(store.state.tasks, today, nowMinutes());
  const head = `<div class="spread"><h3>Next up</h3>${dayPill(info)}</div>`;
  if (!next) {
    return `<div class="card s12 next-card">${head}
      <p class="muted">Nothing left on today's list. Take a breath, or get ahead.</p>
      <div class="row"><button class="btn primary" data-act="task-new" data-date="${esc(addDays(today, 1))}">Plan tomorrow</button>
      <button class="btn" data-act="restart-open">Low energy? Restart mode</button></div></div>`;
  }
  const { task, when } = next;
  const label = when === 'now' ? 'Happening now' : when === 'next' ? 'Coming up' : 'Whenever you are ready';
  const time = task.from ? `${fmtTime(task.from)}${task.to ? ` - ${fmtTime(task.to)}` : ''}` : '';
  const canFocus = !info.studyOff && isStudyTask(task);
  return `<div class="card s12 next-card">${head}
    <div class="eyebrow">${esc(label)}${time ? ` · ${esc(time)}` : ''}</div>
    <h4 class="next-title">${esc(task.title)}</h4>
    <div class="row">
      <button class="btn primary" ${canFocus ? '' : 'hidden'} data-act="focus-task" data-id="${esc(task.id)}">${icon('clock')} Start focus</button>
      <button class="btn" data-act="task-done" data-id="${esc(task.id)}">Mark done</button>
      <button class="btn" data-act="restart-open">Low energy? Restart mode</button>
    </div></div>`;
}

onAction('focus-task', (el) => {
  const task = store.state.tasks.find((t) => t.id === el.dataset.id);
  if (!task) return;
  timer.setStudy({ paper: task.paper || '', chapter: task.chapter || '', label: task.title, task: task.id });
  go('focus');
});
onAction('task-done', (el) => setDone(el.dataset.id, true));

// ---------- restart mode ----------
function planHtml(plan, today) {
  const revSource = plan.revision;
  const small = plan.smallTask
    ? `<b>${esc(plan.smallTask.title)}</b>`
    : revSource ? `<b>${esc(stageName[revSource.stage] ?? revSource.stage)}</b> · ${esc(revSource.chapter.name)}` : 'a small revision or question-bank set (add one when you are ready)';
  return `<ol class="restart-steps">
    <li>One thing that matters: ${plan.top1 ? `<b>${esc(plan.top1.title)}</b>` : 'pick a task to be your one thing'}</li>
    <li>One focus session of ${plan.focusMinutes} minutes</li>
    <li>One small thing: ${small}</li></ol>
    <p class="muted small">${esc(fmt(today, { weekday: 'long' }))} counts as a good day with just these.</p>`;
}

onAction('restart-open', () => {
  const today = todayKey();
  const plan = restartPlan(store.state.tasks, today, revisionBuckets(today).today.concat(revisionBuckets(today).waiting));
  const others = carryTargets(store.state.tasks, today, [plan.top1?.id, plan.smallTask?.id].filter(Boolean)).length;
  const next = studyDayFrom(today, { after: true });
  const body = `<p>Low energy is allowed. Here is the smallest day worth having:</p>${planHtml(plan, today)}
    ${others ? `<label class="check"><input type="checkbox" name="carry" checked> Move the other ${plural(others, 'task')} to ${esc(fmt(next, { weekday: 'long', day: 'numeric', month: 'short' }))} (you can undo it)</label>` : ''}`;
  openModal('Restart my day', body, (d) => startRestart(plan, Boolean(d.carry)), { submitLabel: 'Start small' });
});

function startRestart(plan, carry) {
  const today = todayKey();
  const keep = [plan.top1?.id, plan.smallTask?.id].filter(Boolean);
  const next = studyDayFrom(today, { after: true });
  undoable('Restart mode is on. Small steps count.', (s) => {
    s.days[today] = { ...s.days[today], restart: { top: plan.top1?.id ?? '', small: plan.smallTask?.id ?? '' } };
    for (const t of s.tasks) {
      if (keep.includes(t.id)) { t.date = today; t.snooze = null; if (t.id === plan.top1?.id) t.top3 = true; }
      else if (carry && carryTargets([t], today, keep).length) { t.date = next; t.snooze = null; }
    }
  });
}

function restartCard(restart, today, info) {
  const tasks = store.state.tasks;
  const top = tasks.find((t) => t.id === restart.top);
  const small = tasks.find((t) => t.id === restart.small);
  const rev = small ? null : revisionBuckets(today).today.concat(revisionBuckets(today).waiting)[0];
  const row = (t, extra = '') => `<label class="item"><input type="checkbox" data-change="task-toggle" data-id="${esc(t.id)}" ${t.done ? 'checked' : ''}><span class="grow">${esc(t.title)}</span>${extra}</label>`;
  const sessionDone = store.state.sessions.some((s) => s.date === today);
  return `<div class="card s12 next-card restart-card"><div class="spread"><h3>Restart day</h3>${dayPill(info)}</div>
    <p class="muted">Three small things. That is a whole day.</p>
    <div class="list">
      ${top ? row(top) : '<div class="item"><span class="grow muted">One thing that matters: add a task and star it as Top 3.</span></div>'}
      <div class="item"><input type="checkbox" disabled ${sessionDone ? 'checked' : ''} aria-label="Focus session done"><span class="grow">One 25 minute focus session</span>
        ${sessionDone ? '' : `<button class="btn small primary" data-act="restart-focus">Start 25 min</button>`}</div>
      ${small ? row(small) : rev ? `<div class="item"><span class="grow">${esc(stageName[rev.stage])} · ${esc(rev.chapter.name)}</span><button class="btn small primary" data-act="rev-done" data-id="${esc(rev.paper.id)}" data-k="${esc(rev.chapter.id)}" data-stage="${esc(rev.stage)}">Done</button></div>` : ''}
    </div>
    <div class="row mt"><button class="btn" data-act="restart-off">Back to my full plan</button></div></div>`;
}

onAction('restart-focus', () => { timer.startWith(25); go('focus'); });
onAction('restart-off', () => {
  const today = todayKey();
  store.update((s) => { if (s.days[today]) delete s.days[today].restart; });
  toast('Back to your full plan. Moved tasks stay where they are.');
});

// ---------- carry forward ----------
/** Move tasks to the next study day in one go, with a one-tap Undo. */
export function carryForward(ids) {
  if (!ids.length) return;
  const next = studyDayFrom(todayKey(), { after: true });
  undoable(`Moved ${plural(ids.length, 'task')} to ${fmt(next, { weekday: 'long', day: 'numeric', month: 'short' })}.`, (s) => {
    for (const t of s.tasks) if (ids.includes(t.id)) { t.date = next; t.snooze = null; }
  });
}
onAction('carry-overdue', () => carryForward(overdueTasks().map((t) => t.id)));

// ---------- first-time checklist ----------
export function setupCard() {
  const s = store.state;
  if (s.profile.setupDismissed) return '';
  const steps = setupSteps(s, addDays(todayKey(), 1));
  const left = steps.filter((x) => !x.done);
  if (!left.length) return '';
  return `<div class="card s12 setup-card"><div class="spread"><h3>Getting set up <span class="count soft">${steps.length - left.length}/${steps.length}</span></h3>
    <button class="btn small" data-act="setup-dismiss">Hide this</button></div>
    <ul class="checklist">${steps.map((x) => `<li class="${x.done ? 'done' : ''}">${x.done ? icon('check') : '<span class="box" aria-hidden="true"></span>'}
      ${x.done ? `<span>${esc(x.label)}</span>` : `<a href="${esc(x.href)}">${esc(x.label)}</a>`}</li>`).join('')}</ul></div>`;
}
onAction('setup-dismiss', () => store.update((s) => { s.profile.setupDismissed = true; }));

// ---------- weekly planning: Saturday evening or Monday morning, so Sunday stays pure rest ----------
export function weekPlanCard(now = new Date()) {
  const today = todayKey();
  const start = planningWeekStart(today, now.getDay(), now.getHours());
  if (!start) return '';
  const end = addDays(start, 5); // Monday to Saturday
  const planned = store.state.tasks.filter((t) => t.date >= start && t.date <= end).length;
  return `<div class="card s12 week-plan-card"><div class="spread"><h3>Plan the week ahead</h3>
    <span class="muted">${esc(fmt(start, { day: 'numeric', month: 'short' }))} to ${esc(fmt(end, { day: 'numeric', month: 'short' }))}</span></div>
    <p>${planned ? `${plural(planned, 'task')} planned so far.` : 'Nothing planned yet.'} Ten calm minutes now, and Sunday stays completely free.</p>
    <div class="row"><button class="btn primary" data-act="open-week" data-date="${esc(start)}">Open the week</button>
      ${shareButton('custom', { from: start, to: end, label: 'Share the week with Muse' })}</div></div>`;
}
onAction('open-week', (el) => go('weekly', { date: el.dataset.date }));
