// Doubts inbox and mistake notebook: capture fast while studying, link to paper/chapter/lecture, copy to Muse or a teacher,
// and revise the mistakes before a test.
import { store } from '../store.js';
import { esc, empty, field, options, openModal, onAction, onChange, uid, toast, icon, fmt, todayKey, plural, copyText } from '../util.js';
import { chapterChoices, lectureChoices, paperOfChapter, linkLabel, formatDoubts, formatMistakes } from '../links.js';
import { moveToTrash } from '../trash.js';
import { rerender } from '../router.js';

export const title = 'Catch every doubt. Fix every mistake once.';

export const SOURCES = [['qbank', 'Question bank'], ['test', 'Test'], ['class', 'Class / lecture'], ['mock', 'Mock / past paper']];
const sourceName = (k) => SOURCES.find(([key]) => key === k)?.[1] ?? k;
const ui = { showResolved: false, picked: new Set(), source: '', unrevisedOnly: true };
const labelOf = (x) => linkLabel(store.state.papers, x);

// ---------- shared form pieces ----------
const linkFields = (x = {}) => {
  const { papers } = store.state;
  return `<div class="form2">
    ${field({ label: 'Chapter', name: 'chapter', type: 'select', value: x.chapter || '', choices: chapterChoices(papers), attrs: 'data-change="link-chapter"' })}
    ${field({ label: 'Lecture', name: 'lecture', type: 'select', value: x.lecture || '', choices: lectureChoices(papers, x.chapter || '') })}
  </div>`;
};
onChange('link-chapter', (el) => {
  const lecture = el.closest('form').querySelector('[name=lecture]');
  if (lecture) lecture.innerHTML = options(lectureChoices(store.state.papers, el.value), '');
});
const links = (d) => ({ chapter: d.chapter || '', paper: paperOfChapter(store.state.papers, d.chapter), lecture: d.lecture || '' });

// ---------- doubts ----------
/** Open the doubt form (also used by quick-add). `prefill.id` edits an existing doubt. */
export function openDoubtForm(prefill = {}) {
  const old = prefill.id ? store.state.doubts.find((d) => d.id === prefill.id) : null;
  const x = { ...old, ...prefill };
  const body = `${field({ label: 'What is the doubt?', name: 'text', type: 'textarea', value: x.text || '', required: true, attrs: 'rows="3"' })}${linkFields(x)}
    ${old ? field({ label: 'Answer / what cleared it', name: 'answer', type: 'textarea', value: x.answer || '', attrs: 'rows="2"' }) : ''}`;
  openModal(old ? 'Edit doubt' : 'New doubt', body, (d) => {
    const text = d.text.trim();
    if (!text) return false;
    store.update((s) => {
      if (old) Object.assign(s.doubts.find((y) => y.id === old.id), { text, ...links(d), answer: String(d.answer || '') });
      else s.doubts.push({ id: uid(), text, ...links(d), date: todayKey(), resolved: false, answer: '' });
    });
    toast(old ? 'Doubt updated' : 'Doubt saved. Ask it when you are ready.');
  }, { submitLabel: old ? 'Save' : 'Add doubt' });
}

function doubtRow(d) {
  const label = labelOf(d);
  return `<div class="item${d.resolved ? ' done' : ''}">
    <input type="checkbox" data-change="doubt-pick" data-id="${esc(d.id)}" ${ui.picked.has(d.id) ? 'checked' : ''} aria-label="Select to copy: ${esc(d.text)}">
    <div class="grow"><span>${esc(d.text)}</span>${label ? `<small class="muted block">${esc(label)}</small>` : ''}
      ${d.answer ? `<small class="muted block">Answer: ${esc(d.answer)}</small>` : ''}</div>
    <small class="muted">${esc(fmt(d.date, { day: 'numeric', month: 'short' }))}</small>
    <button class="btn small" data-act="doubt-resolve" data-id="${esc(d.id)}">${d.resolved ? 'Reopen' : 'Cleared'}</button>
    <button class="icon-btn" data-act="doubt-edit" data-id="${esc(d.id)}" aria-label="Edit doubt">${icon('edit')}</button>
    <button class="icon-btn" data-act="doubt-del" data-id="${esc(d.id)}" aria-label="Delete doubt">${icon('x')}</button></div>`;
}

// ---------- mistakes ----------
export function openMistakeForm(prefill = {}) {
  const old = prefill.id ? store.state.mistakes.find((m) => m.id === prefill.id) : null;
  const x = { source: 'qbank', ...old, ...prefill };
  const body = `${field({ label: 'What went wrong?', name: 'text', type: 'textarea', value: x.text || '', required: true, attrs: 'rows="2"' })}
    ${field({ label: 'The right way / what to remember', name: 'fix', type: 'textarea', value: x.fix || '', attrs: 'rows="2"' })}
    ${linkFields(x)}${field({ label: 'Where did it happen?', name: 'source', type: 'select', value: x.source, choices: SOURCES })}`;
  openModal(old ? 'Edit mistake' : 'New mistake', body, (d) => {
    const text = d.text.trim();
    if (!text) return false;
    store.update((s) => {
      const patch = { text, fix: String(d.fix || '').trim(), ...links(d), source: d.source };
      if (old) Object.assign(s.mistakes.find((y) => y.id === old.id), patch);
      else s.mistakes.push({ id: uid(), ...patch, date: todayKey(), revised: false });
    });
    toast(old ? 'Mistake updated' : 'Saved. Revise it before your next test.');
  }, { submitLabel: old ? 'Save' : 'Add mistake' });
}

const shownMistakes = () => store.state.mistakes.filter((m) => (!ui.source || m.source === ui.source) && (!ui.unrevisedOnly || !m.revised));
function mistakeRow(m) {
  const label = labelOf(m);
  return `<div class="item${m.revised ? ' done' : ''}"><div class="grow"><span>${esc(m.text)}</span>
    ${m.fix ? `<small class="muted block">Fix: ${esc(m.fix)}</small>` : ''}
    <small class="muted block">${esc([label, sourceName(m.source)].filter(Boolean).join(' · '))}</small></div>
    <button class="btn small" data-act="mistake-revised" data-id="${esc(m.id)}">${m.revised ? 'Revise again' : 'Revised'}</button>
    <button class="icon-btn" data-act="mistake-edit" data-id="${esc(m.id)}" aria-label="Edit mistake">${icon('edit')}</button>
    <button class="icon-btn" data-act="mistake-del" data-id="${esc(m.id)}" aria-label="Delete mistake">${icon('x')}</button></div>`;
}

export function render(el) {
  const { doubts } = store.state;
  const open = doubts.filter((d) => !d.resolved);
  const list = (ui.showResolved ? doubts : open).slice().sort((a, b) => b.date.localeCompare(a.date));
  const mistakes = shownMistakes();
  el.innerHTML = `<div class="grid">
    <div class="card s12"><div class="spread"><div><h3>Doubts inbox <span class="count soft">${open.length}</span></h3>
      <p class="muted small">Jot a doubt the moment it appears, then ask it later. Tick the ones to copy.</p></div>
      <button class="btn primary" data-act="doubt-new">${icon('plus')} New doubt</button></div>
      <div class="row mt"><button class="btn" data-act="doubt-copy" ${ui.picked.size ? '' : 'disabled'}>Copy selected (${ui.picked.size})</button>
        <button class="btn" data-act="doubt-copy-open" ${open.length ? '' : 'disabled'}>Copy all open</button>
        <label class="check"><input type="checkbox" data-change="doubt-show-resolved" ${ui.showResolved ? 'checked' : ''}> Show cleared</label></div>
      <div class="list mt">${list.length ? list.map(doubtRow).join('') : empty('No doubts waiting. When one pops up in a lecture, add it here in two taps.')}</div></div>
    <div class="card s12"><div class="spread"><div><h3>Mistake notebook <span class="count soft">${store.state.mistakes.filter((m) => !m.revised).length}</span></h3>
      <p class="muted small">Log a mistake once, with the right way. Revise the list before each test.</p></div>
      <button class="btn primary" data-act="mistake-new">${icon('plus')} New mistake</button></div>
      <div class="form2 mt">${field({ label: 'Where', name: 'srcFilter', type: 'select', value: ui.source, choices: [['', 'Everywhere'], ...SOURCES], attrs: 'data-change="mistake-source"' })}
        <label class="check"><input type="checkbox" data-change="mistake-unrevised" ${ui.unrevisedOnly ? 'checked' : ''}> Only mistakes I have not revised</label></div>
      <div class="row mt"><button class="btn" data-act="mistake-copy" ${mistakes.some((m) => !m.revised) ? '' : 'disabled'}>Copy revision list</button></div>
      <div class="list mt">${mistakes.length ? mistakes.map(mistakeRow).join('') : empty(ui.unrevisedOnly ? 'Nothing left to revise. Lovely.' : 'No mistakes logged yet. They are how you get better, so write them down.')}</div></div>
  </div>`;
}

// ---------- actions ----------
const copied = async (text, what) => toast((await copyText(text)) ? `${what} copied. Paste it into your chat.` : 'Could not copy. Select the text and copy it by hand.');

onAction('doubt-new', () => openDoubtForm());
onAction('doubt-edit', (el) => openDoubtForm({ id: el.dataset.id }));
onAction('doubt-del', (el) => { ui.picked.delete(el.dataset.id); moveToTrash('doubt', el.dataset.id); });
onAction('doubt-resolve', (el) => store.update((s) => { const d = s.doubts.find((x) => x.id === el.dataset.id); if (d) d.resolved = !d.resolved; }));
onChange('doubt-pick', (el) => { ui.picked[el.checked ? 'add' : 'delete'](el.dataset.id); rerender(); });
onChange('doubt-show-resolved', (el) => { ui.showResolved = el.checked; rerender(); });
onAction('doubt-copy', () => copied(formatDoubts(store.state.papers, store.state.doubts.filter((d) => ui.picked.has(d.id))), 'Doubts'));
onAction('doubt-copy-open', () => copied(formatDoubts(store.state.papers, store.state.doubts.filter((d) => !d.resolved)), 'Open doubts'));

onAction('mistake-new', () => openMistakeForm());
onAction('mistake-edit', (el) => openMistakeForm({ id: el.dataset.id }));
onAction('mistake-del', (el) => moveToTrash('mistake', el.dataset.id));
onAction('mistake-revised', (el) => store.update((s) => { const m = s.mistakes.find((x) => x.id === el.dataset.id); if (m) m.revised = !m.revised; }));
onChange('mistake-source', (el) => { ui.source = el.value; rerender(); });
onChange('mistake-unrevised', (el) => { ui.unrevisedOnly = el.checked; rerender(); });
onAction('mistake-copy', () => copied(formatMistakes(store.state.papers, shownMistakes().filter((m) => !m.revised)), 'Revision list'));
