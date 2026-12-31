// B.Com exam mode: subjects, exam date/time, syllabus topics with revision status, important questions.
// What exam days and run-up days do to CA study is decided in dayType.js; this page only holds her B.Com data.
import { store } from '../store.js';
import { esc, empty, field, openModal, onAction, onChange, uid, toast, icon, fmt, fmtTime, todayKey, daysBetween, plural, pct } from '../util.js';
import { openTaskForm } from '../tasks.js';
import { moveToTrash } from '../trash.js';

export const title = 'B.Com, without losing your CA rhythm.';

/** Topic status steps. A tap on the status moves it one step along. */
export const STATUS = [['todo', 'Not started'], ['revising', 'Revising'], ['done', 'Revised']];
const nextStatus = (s) => STATUS[(STATUS.findIndex(([k]) => k === s) + 1) % STATUS.length][0];
const statusLabel = (s) => STATUS.find(([k]) => k === s)?.[1] ?? 'Not started';
const NEAR_DAYS = 14;

const findSubject = (s, id) => s.bcom.subjects.find((x) => x.id === id);
const countdownText = (key) => {
  const n = daysBetween(todayKey(), key);
  return n < 0 ? 'exam over' : n === 0 ? 'exam today' : n === 1 ? 'tomorrow' : `in ${n} days`;
};

/** Subjects with a coming exam within `NEAR_DAYS`, soonest first. Used by the dashboard card. */
export const upcomingBcom = (today = todayKey(), subjects = store.state.bcom.subjects) => subjects
  .filter((x) => x.examDate && x.examDate >= today && daysBetween(today, x.examDate) <= NEAR_DAYS)
  .sort((a, b) => a.examDate.localeCompare(b.examDate));

const topicShare = (subject) => pct((subject.topics || []).filter((t) => t.status === 'done').length, (subject.topics || []).length);

/** Dashboard card: appears only when a B.Com exam is near. */
export function bcomCountdownCard() {
  const list = upcomingBcom();
  if (!list.length) return '';
  return `<div class="card s12 bcom-card"><div class="spread"><h3>B.Com exams coming up</h3><a class="btn small" href="#bcom">B.Com page</a></div>
    <div class="list">${list.map((x) => `<div class="item"><span class="grow"><b>${esc(x.name)}</b> · ${esc(fmt(x.examDate, { weekday: 'short', day: 'numeric', month: 'short' }))}${x.examTime ? ` at ${esc(fmtTime(x.examTime))}` : ''}</span>
      <span class="tag">${esc(countdownText(x.examDate))}</span><small class="muted">${topicShare(x)}% revised</small></div>`).join('')}</div></div>`;
}

function subjectCard(x) {
  const topics = x.topics || [];
  const questions = x.questions || [];
  const ref = `data-id="${esc(x.id)}"`;
  return `<div class="card s6 bcom-subject">
    <div class="spread"><div><h3>${esc(x.name)}</h3>
      <small class="muted">${x.examDate ? `${esc(fmt(x.examDate, { weekday: 'short', day: 'numeric', month: 'short' }))}${x.examTime ? ` at ${esc(fmtTime(x.examTime))}` : ''} · ${esc(countdownText(x.examDate))}` : 'No exam date yet'}</small></div>
      <div class="row"><button class="icon-btn" data-act="bcom-edit" ${ref} aria-label="Edit ${esc(x.name)}">${icon('edit')}</button>
      <button class="icon-btn" data-act="bcom-del" ${ref} aria-label="Delete ${esc(x.name)}">${icon('x')}</button></div></div>
    <h4 class="mt">Syllabus topics <small class="muted">${topicShare(x)}% revised</small></h4>
    <div class="list">${topics.length ? topics.map((t) => `<div class="item"><span class="grow">${esc(t.name)}</span>
      <button class="btn small status-${esc(t.status)}" data-act="bcom-topic-step" ${ref} data-k="${esc(t.id)}" aria-label="${esc(t.name)}: ${esc(statusLabel(t.status))}. Tap to change.">${esc(statusLabel(t.status))}</button>
      <button class="icon-btn" data-act="bcom-topic-del" ${ref} data-k="${esc(t.id)}" aria-label="Remove ${esc(t.name)}">${icon('x')}</button></div>`).join('') : empty('Add topics one by one, or paste the whole list.')}</div>
    <div class="addrow"><input class="field" data-bcom-topic="${esc(x.id)}" placeholder="Add a topic..." aria-label="New topic for ${esc(x.name)}"><button data-act="bcom-topic-add" ${ref} aria-label="Add topic">${icon('plus')}</button></div>
    <button class="btn mt" data-act="bcom-topic-bulk" ${ref}>Paste topic list</button>
    <h4 class="mt">Important questions <small class="muted">${plural(questions.filter((q) => q.done).length, 'done', 'done')} of ${questions.length}</small></h4>
    <div class="list">${questions.length ? questions.map((q) => `<label class="item"><input type="checkbox" data-change="bcom-q-done" ${ref} data-k="${esc(q.id)}" ${q.done ? 'checked' : ''}>
      <span class="grow">${esc(q.text)}</span><button type="button" class="icon-btn" data-act="bcom-q-del" ${ref} data-k="${esc(q.id)}" aria-label="Remove question">${icon('x')}</button></label>`).join('') : empty('Questions your teacher flagged, or ones you keep getting wrong.')}</div>
    <div class="addrow"><input class="field" data-bcom-q="${esc(x.id)}" placeholder="Add an important question..." aria-label="New question for ${esc(x.name)}"><button data-act="bcom-q-add" ${ref} aria-label="Add question">${icon('plus')}</button></div>
    <button class="btn primary mt" data-act="bcom-plan" ${ref}>Plan a study task</button>
  </div>`;
}

export function render(el) {
  const list = store.state.bcom.subjects.slice().sort((a, b) => (a.examDate || '9').localeCompare(b.examDate || '9'));
  const { bcomMode, bcomLeadDays } = store.state.profile;
  el.innerHTML = `<div class="grid">
    <div class="card s12"><div class="spread"><div><h3>B.Com</h3>
      <p class="muted small">Add each subject with its exam date. On an exam day CA study has no target, and for ${esc(plural(bcomLeadDays ?? 2, 'day'))} before it CA study is
      <b>${bcomMode === 'pause' ? 'paused' : 'light'}</b>. Change that in Settings &gt; Study days.</p></div>
      <button class="btn primary" data-act="bcom-new">${icon('plus')} Add subject</button></div></div>
    ${list.length ? list.map(subjectCard).join('') : `<div class="card s12">${empty('No B.Com subjects yet. Add one with its exam date and the planner will protect the days around it.')}</div>`}
  </div>`;
}

const subjectForm = (x = {}) => `${field({ label: 'Subject', name: 'name', value: x.name || '', required: true })}
  <div class="form2">${field({ label: 'Exam date', name: 'examDate', type: 'date', value: x.examDate || '' })}${field({ label: 'Exam time', name: 'examTime', type: 'time', value: x.examTime || '' })}</div>`;

onAction('bcom-new', () => openModal('New B.Com subject', subjectForm(), (d) => {
  const name = d.name.trim();
  if (!name) return false;
  store.update((s) => s.bcom.subjects.push({ id: uid(), name, examDate: d.examDate || '', examTime: d.examTime || '', topics: [], questions: [] }));
  toast(d.examDate ? 'Subject added. Its exam day is now protected.' : 'Subject added.');
}, { submitLabel: 'Add subject' }));

onAction('bcom-edit', (el) => {
  const x = findSubject(store.state, el.dataset.id);
  if (x) openModal('Edit subject', subjectForm(x), (d) => {
    if (!d.name.trim()) return false;
    store.update((s) => Object.assign(findSubject(s, x.id), { name: d.name.trim(), examDate: d.examDate || '', examTime: d.examTime || '' }));
  });
});
onAction('bcom-del', (el) => moveToTrash('bcom', el.dataset.id));

const addTopics = (id, names) => {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (!clean.length) return;
  store.update((s) => findSubject(s, id).topics.push(...clean.map((name) => ({ id: uid(), name, status: 'todo' }))));
  toast(`${plural(clean.length, 'topic')} added`);
};
onAction('bcom-topic-add', (el) => addTopics(el.dataset.id, [document.querySelector(`[data-bcom-topic="${CSS.escape(el.dataset.id)}"]`).value]));
onAction('bcom-topic-bulk', (el) => openModal('Topics, one per line', field({ label: 'Topics', name: 'list', type: 'textarea', attrs: 'rows="10"' }),
  (d) => addTopics(el.dataset.id, d.list.split('\n')), { submitLabel: 'Add topics' }));
onAction('bcom-topic-step', (el) => store.update((s) => {
  const t = findSubject(s, el.dataset.id)?.topics.find((x) => x.id === el.dataset.k);
  if (t) t.status = nextStatus(t.status);
}));
onAction('bcom-topic-del', (el) => store.update((s) => {
  const x = findSubject(s, el.dataset.id);
  if (x) x.topics = x.topics.filter((t) => t.id !== el.dataset.k);
}));

onAction('bcom-q-add', (el) => {
  const text = document.querySelector(`[data-bcom-q="${CSS.escape(el.dataset.id)}"]`).value.trim();
  if (text) store.update((s) => findSubject(s, el.dataset.id).questions.push({ id: uid(), text, done: false }));
});
onChange('bcom-q-done', (el) => store.update((s) => {
  const q = findSubject(s, el.dataset.id)?.questions.find((x) => x.id === el.dataset.k);
  if (q) q.done = el.checked;
}));
onAction('bcom-q-del', (el) => {
  store.update((s) => { const x = findSubject(s, el.dataset.id); if (x) x.questions = x.questions.filter((q) => q.id !== el.dataset.k); });
});

onAction('bcom-plan', (el) => {
  const x = findSubject(store.state, el.dataset.id);
  if (x) openTaskForm({ title: `B.Com ${x.name}: `, type: 'B.Com', priority: x.examDate && daysBetween(todayKey(), x.examDate) <= 3 ? 'high' : 'medium' });
});
