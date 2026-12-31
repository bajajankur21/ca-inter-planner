// Settings, profile, sync and backup.
import { store } from '../store.js';
import { shareButton } from '../museUi.js';
import { esc, options, toast, undoToast, onAction, onChange, icon, downloadBackup, downloadFile, fmt, dateKey, todayKey, plural } from '../util.js';
import { calendarEvents, buildIcs } from '../ics.js';
import { LIMITS, setLengths } from '../focusTimer.js';
import { invalidate as rebuildFocusRoom } from './focus.js';
import { KEEP_DAYS, kindName, entryLabel, restoreFromTrash, deleteForever } from '../trash.js';

export const title = 'Make it yours.';

const num = (label, group, key, value, min, max) =>
  `<label class="lbl">${label}<input class="field" type="number" min="${esc(min)}" max="${esc(max)}" value="${esc(value)}" data-change="${esc(group)}" data-field="${esc(key)}"></label>`;

export function render(el) {
  const { profile: p, timer: t } = store.state;
  el.innerHTML = `
  <div class="grid">
    <div class="card s6"><h3>Profile</h3><div class="stack">
      <label class="lbl">Your name<input class="field" value="${esc(p.name)}" placeholder="So the dashboard can greet you" data-change="profile" data-field="name"></label>
      <div class="form2">
        <label class="lbl">CA Inter exam date<input class="field" type="date" value="${esc(p.examDate)}" data-change="profile" data-field="examDate"></label>
        <label class="lbl">Attempt<input class="field" value="${esc(p.attempt)}" placeholder="e.g. May 2027" data-change="profile" data-field="attempt"></label>
        <label class="lbl">Week starts on<select class="field" data-change="profile" data-field="weekStart">${options([[1, 'Monday'], [0, 'Sunday']], p.weekStart)}</select></label>
        ${num('Daily study goal (hours)', 'profile', 'dailyGoalHours', p.dailyGoalHours, 1, 16)}
        ${num('Saturday study goal (hours, light day)', 'profile', 'saturdayGoalHours', p.saturdayGoalHours, 0, 8)}
        ${num('Water target (glasses)', 'profile', 'waterTarget', p.waterTarget, 1, 16)}
        <label class="lbl">Appearance<select class="field" data-change="profile" data-field="theme">${options([['dark', 'Dark (chocolate and rose)'], ['light', 'Light (cream)']], p.theme)}</select></label>
      </div>
      <label class="check"><input type="checkbox" ${p.sound ? 'checked' : ''} data-change="profile" data-field="sound"> Sounds (owl hoot and session chime)</label>
    </div></div>
    <div class="card s6"><h3>Focus timer</h3><div class="form2">
      ${Object.entries(LIMITS).map(([key, l]) => num(l.label, 'timer', key, t[key], l.min, l.max)).join('')}
    </div><p class="muted">You can also change these in the Focus room. Many CA students like 50 minutes focus and a 10 minute break.</p></div>
    ${studyDaysCard(p)}
    <div class="card s12"><h3>Sync across devices</h3>
      <p class="muted">Sign in with Google on each device (laptop, phone) and the planner stays the same everywhere.
      Only your Google account can see your data. Vision board photos stay on the device where you added them.</p>
      <p><b data-sync-label></b> <span data-sync-when="in">as <span data-sync-email></span></span></p>
      <p class="muted" data-sync-detail></p>
      <p class="muted" data-sync-last></p>
      <div class="row">
        <button class="btn primary" data-act="sync-signin" data-sync-when="out">Sign in with Google</button>
        <button class="btn" data-act="sync-signout" data-sync-when="in">Sign out</button>
        <button class="btn" data-act="sync-forget" data-sync-when="in">Sign out and remove from this device</button>
      </div>
      <p class="muted" data-sync-when="in">On a shared or borrowed computer, use "remove from this device": your planner stays in your Google account.</p>
    </div>
    <div class="card s12"><h3>Muse</h3>
      <p class="muted">Copy your plan or progress to paste into your chat with Muse, and bring her plan back in. You choose exactly what is shared, and nothing is sent anywhere by the app.</p>
      <div class="row">${shareButton('', { label: 'Share with Muse' })}<button class="btn" data-act="muse-import">Import Muse plan</button><button class="btn" data-act="muse-note">Paste Muse's note</button></div>
      <details class="mt"><summary>Why can't Muse just look at my planner by herself?</summary>
        <p class="muted">That would need a small private server for the planner (a Firebase Cloud Function, which needs Firebase's paid plan)
        and a way for Muse to sign in to it safely. Chat assistants generally can't hold a private key and log in for you, so a link
        Muse could open would have to be open to anyone who has it. Copy and paste keeps you in charge: nothing leaves the planner until you copy it,
        and you see exactly what goes.</p></details>
    </div>
    <div class="card s12"><h3>Calendar</h3>
      <p class="muted">Download your exam dates (CA papers and B.Com) and upcoming timed tasks as a calendar file for Apple or Google Calendar.
      It is a one-time copy, so the planner stays the main place: download again after big changes and the events update.</p>
      <div class="row"><button class="btn" data-act="ics-export">${icon('calendar')} Export to calendar (.ics)</button></div>
    </div>
    <div class="card s12"><h3>Backup &amp; restore</h3>
      <p class="muted">The planner is always saved in this browser, and in your Google account once you sign in.
      A backup file is still a good idea now and then, especially before clearing browser data.</p>
      <div class="row">
        <button class="btn primary" data-act="backup-export">${icon('download')} Download backup</button>
        <label class="btn">${icon('upload')} Restore from backup<input type="file" accept="application/json,.json" class="sr-only" data-change="backup-import"></label>
        <button class="btn" data-act="reset-all">Start fresh</button>
      </div>
    </div>
    ${trashCard()}
  </div>`;
}

const TRASH_SHOWN = 30;
function trashCard() {
  const list = [...store.state.trash].sort((a, b) => b.deletedAt - a.deletedAt);
  const row = (e) => `<div class="item"><span class="tag">${esc(kindName(e.kind))}</span>
    <span class="grow">${esc(entryLabel(e))}</span><small class="muted">${esc(fmt(dateKey(new Date(e.deletedAt)), { day: 'numeric', month: 'short' }))}</small>
    <button class="btn small" data-act="trash-restore" data-id="${esc(e.id)}">Restore</button>
    <button class="icon-btn" data-act="trash-forever" data-id="${esc(e.id)}" aria-label="Delete forever: ${esc(entryLabel(e))}">${icon('x')}</button></div>`;
  return `<div class="card s12"><h3>Trash <span class="count">${list.length}</span></h3>
    <p class="muted">Deleted tasks, chapters, library tasks, doubts, mistakes and habits wait here for ${KEEP_DAYS} days, then go for good.</p>
    <div class="list">${list.length ? list.slice(0, TRASH_SHOWN).map(row).join('') : '<p class="muted small">Nothing in the trash.</p>'}</div></div>`;
}

const paperExamRow = (paper) => `<div class="form2 exam-row"><span class="lbl"><b>${esc(paper.short)}</b> ${esc(paper.name)}</span>
  <div class="row"><input class="field" type="date" value="${esc(paper.examDate || '')}" aria-label="${esc(paper.short)} exam date" data-change="paper-exam" data-id="${esc(paper.id)}" data-key="examDate">
  <input class="field" type="time" value="${esc(paper.examTime || '')}" aria-label="${esc(paper.short)} exam time" data-change="paper-exam" data-id="${esc(paper.id)}" data-key="examTime"></div></div>`;

/** Day types (js/dayType.js): which days are rest, light or exam days. Priority: exam, occasion, Sunday, B.Com, Saturday. */
function studyDaysCard(p) {
  return `<div class="card s12"><h3>Study days &amp; exams</h3>
    <p class="muted">Exam days and no-study occasions have no study target and no study reminders. An occasion marked
    "normal study day" turns a Sunday into a study day.</p>
    <div class="form2">
      <label class="check"><input type="checkbox" ${p.sundayRest !== false ? 'checked' : ''} data-change="profile" data-field="sundayRest"> Sunday is a rest day</label>
      <label class="lbl">Weekly revision (R3) on<select class="field" data-change="profile" data-field="revisionDay">${options([['saturday', 'Saturday'], ['monday', 'Monday']], p.revisionDay)}</select></label>
      <label class="lbl">Before a B.Com exam, CA study is<select class="field" data-change="profile" data-field="bcomMode">${options([['light', 'Light'], ['pause', 'Paused']], p.bcomMode)}</select></label>
      ${num('...for this many days before it (0 = off)', 'profile', 'bcomLeadDays', p.bcomLeadDays ?? 2, 0, 7)}
    </div>
    <h4 class="mt">CA paper exam dates</h4>
    <p class="muted">Optional. Each paper's exam day becomes an exam day in the planner. B.Com exam dates live on the B.Com page.</p>
    <div class="stack">${store.state.papers.map(paperExamRow).join('')}</div>
  </div>`;
}

function coerce(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.type === 'number') return Number(el.value);
  if (el.dataset.field === 'weekStart') return Number(el.value);
  return el.value;
}

function saveProfile(el) {
  const value = coerce(el);
  if (el.type === 'number' && (!Number.isFinite(value) || value < Number(el.min) || value > Number(el.max))) {
    toast(`Pick a number from ${el.min} to ${el.max}.`);
    return;
  }
  store.update((s) => { s.profile[el.dataset.field] = value; });
}

// Shared by every page that edits the profile (settings, papers page).
onChange('profile', saveProfile);
onChange('timer', (el) => {
  const error = setLengths({ [el.dataset.field]: Number(el.value) });
  if (error) toast(error);
});

onAction('ics-export', () => {
  const events = calendarEvents(store.state, todayKey());
  if (!events.length) return toast('Nothing to export yet. Add exam dates or timed tasks first.');
  downloadFile(buildIcs(events), `ca-atelier-calendar-${todayKey()}.ics`, 'text/calendar');
  return toast(`Calendar file ready with ${plural(events.length, 'event')}. Open it to add them to your calendar.`);
});
onAction('backup-export', () => {
  downloadBackup(store.exportJson());
  toast('Backup downloaded');
});
onChange('backup-import', async (el) => {
  const file = el.files[0];
  el.value = '';
  if (!file) return;
  if (!confirm('Restoring replaces everything currently in the planner, including on your other devices if you are signed in. Continue?')) return;
  try {
    const before = store.snapshot();
    const repairs = store.importJson(await file.text());
    rebuildFocusRoom();
    undoToast(repairs ? `Backup restored. ${repairs} unsafe value${repairs === 1 ? ' was' : 's were'} repaired or removed.` : 'Backup restored.', () => {
      store.restore(before);
      rebuildFocusRoom();
      toast('Undone. Your planner is back as it was before the restore.');
    });
  } catch {
    toast('That file is not a CA Atelier backup.');
  }
});
onAction('reset-all', () => {
  if (!confirm('Delete ALL planner data? If you are signed in, this also clears it on your other devices. Download a backup first if unsure.')) return;
  store.reset();
  rebuildFocusRoom();
  toast('Fresh start');
});
onAction('trash-restore', (el) => restoreFromTrash(el.dataset.id));
onAction('trash-forever', (el) => {
  if (confirm('Delete this forever? It cannot be brought back.')) deleteForever(el.dataset.id);
});
onChange('paper-exam', (el) => {
  const { id, key: field } = el.dataset;
  if (field !== 'examDate' && field !== 'examTime') return;
  store.update((s) => { const paper = s.papers.find((x) => x.id === id); if (paper) paper[field] = el.value; });
  toast(field === 'examDate' && el.value ? 'Exam day saved. It will show as an exam day with no study target.' : 'Saved');
});
