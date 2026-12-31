// After a focus session: "What did you get done?" One optional form to note it and update whatever the session
// was linked to: the task, the lecture's watched %, the chapter's steps and question bank numbers. One Undo for all of it.
import { store } from './store.js';
import { esc, field, openModal, onAction, toast } from './util.js';
import { STAGES } from './stages.js';
import { markStage } from './revisionCard.js';
import { withWatched, tickLectureIfWatched, clampPct } from './chapterDetails.js';
import { undoable } from './trash.js';
import { onTimer } from './focusTimer.js';

const WRAP_STAGES = STAGES.filter((st) => st.key !== 'read'); // the lecture step follows the watched %
const count = (v) => Math.max(0, Math.round(Number(v) || 0));

/** Find a chapter by id across papers (a session may not know its paper). */
export function locateChapter(s, chapterId) {
  for (const paper of s.papers) {
    const chapter = paper.chapters.find((c) => c.id === chapterId);
    if (chapter) return { paper, chapter };
  }
  return null;
}

function formBody(session) {
  const s = store.state;
  const task = session.task && s.tasks.find((t) => t.id === session.task);
  const found = session.chapter && locateChapter(s, session.chapter);
  const lecture = found && session.lecture && (found.chapter.lectures || []).find((l) => l.id === session.lecture);
  const parts = [
    `<p class="muted">${esc(session.minutes)} minutes${session.label ? ` on "${esc(session.label)}"` : ''}. Lovely work.
      Everything here is optional: note what you did and update your progress in one go.</p>`,
    field({ label: 'What did you get done?', name: 'note', type: 'textarea', value: session.note || '', attrs: 'rows="2"', placeholder: 'e.g. Finished AS 2 lecture, 12 questions' }),
  ];
  if (task && !task.done) parts.push(field({ label: `Mark "${task.title}" done`, name: 'taskDone', type: 'checkbox' }));
  if (found) {
    const { paper, chapter } = found;
    const open = WRAP_STAGES.filter((st) => !chapter.marks?.[st.key]);
    parts.push(`<h4 class="mt">${esc(paper.short)} · ${esc(chapter.name)}</h4>`);
    if (lecture) {
      parts.push(field({
        label: `Lecture ${lecture.no ? `${lecture.no}: ` : ''}${lecture.title}, watched %`, name: 'watched', type: 'number',
        value: lecture.watched || 0, attrs: 'min="0" max="100" step="5"',
      }));
    }
    if (open.length) {
      parts.push(`<fieldset class="wrap-steps"><legend>Steps finished</legend>
        ${open.map((st) => field({ label: st.name, name: `stage-${st.key}`, type: 'checkbox' })).join('')}</fieldset>`);
    }
    parts.push(`<div class="form2">
      ${field({ label: 'Question bank: attempted now', name: 'qa', type: 'number', attrs: 'min="0" max="999"' })}
      ${field({ label: 'Question bank: correct', name: 'qc', type: 'number', attrs: 'min="0" max="999"' })}</div>`);
  } else {
    parts.push('<p class="muted small">Tip: pick a chapter (and lecture) in the focus room before you start, and you can update its progress here.</p>');
  }
  return parts.join('');
}

/** Apply the wrap-up form to the planner (inside store.update). Returns how many things changed. */
export function applyWrap(s, session, d, today) {
  let changed = 0;
  const saved = s.sessions.find((x) => x.id === session.id);
  const note = String(d.note || '').trim();
  if (saved && note !== (saved.note || '')) { saved.note = note; changed += 1; }
  const task = session.task && s.tasks.find((t) => t.id === session.task);
  if (task && d.taskDone && !task.done) {
    Object.assign(task, { done: true, doneAt: Date.now(), snooze: null });
    changed += 1;
  }
  const found = session.chapter && locateChapter(s, session.chapter);
  if (!found) return changed;
  const c = found.chapter;
  if (session.lecture && d.watched !== undefined && d.watched !== '') {
    const i = (c.lectures || []).findIndex((l) => l.id === session.lecture);
    const watched = clampPct(d.watched);
    if (i >= 0 && c.lectures[i].watched !== watched) {
      c.lectures = c.lectures.map((l, j) => (j === i ? withWatched(l, watched, today) : l));
      tickLectureIfWatched(c, today);
      changed += 1;
    }
  }
  WRAP_STAGES.forEach(({ key }) => {
    if (d[`stage-${key}`] && !c.marks?.[key]) { markStage(c, key, true); changed += 1; }
  });
  const qa = count(d.qa);
  if (qa) {
    c.qAttempted = (c.qAttempted || 0) + qa;
    c.qCorrect = (c.qCorrect || 0) + Math.min(qa, count(d.qc));
    changed += 1;
  }
  return changed;
}

/** Open the wrap-up for a saved session. Waits politely if another dialog is open. */
export function openSessionWrap(session) {
  if (!session) return;
  if (!document.getElementById('modalbg')?.hidden) {
    toast('Session saved. Note what you did from "Sessions today" in the focus room.');
    return;
  }
  openModal('What did you get done?', formBody(session), (d) => {
    const today = session.date;
    const { sessions, tasks, papers } = store.state; // all applyWrap touches
    if (!applyWrap(structuredClone({ sessions, tasks, papers }), session, d, today)) return; // nothing to save: just close
    undoable('Progress updated from your session.', (s) => { applyWrap(s, session, d, today); });
  }, { submitLabel: 'Save' });
}

// Ask right after a focus session ends (finished, or ended early with minutes saved), whatever page she is on.
onTimer((type, detail) => {
  if ((type === 'complete' && detail.mode === 'focus') || type === 'saved') openSessionWrap(detail.session);
});
onAction('session-wrap', (el) => openSessionWrap(store.state.sessions.find((x) => x.id === el.dataset.id)));
