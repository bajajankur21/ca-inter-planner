// Task library page: the reusable tasks she picks from when planning. Never schedules anything by itself.
import { store } from '../store.js';
import { esc, empty, field, openModal, icon, toast, onAction, onChange, plural } from '../util.js';
import { PRIORITIES, typeChoices, openTaskForm, paperShort } from '../tasks.js';
import { searchLibrary, findItem, addLibraryItem, updateLibraryItem, duplicateLibraryItem, normaliseLibraryItem, prefillFrom } from '../library.js';
import { moveToTrash } from '../trash.js';

export const title = 'Type it once, reuse it any day.';

const ui = { query: '', type: '', archived: false };

function itemRow(x) {
  const meta = [x.type, x.paper && paperShort(x.paper), x.duration && `${x.duration} min`, x.uses && `used ${plural(x.uses, 'time')}`].filter(Boolean);
  return `<div class="item lib-item">
    <button class="icon-btn${x.fav ? ' on' : ''}" data-act="lib-fav" data-id="${esc(x.id)}" aria-pressed="${esc(Boolean(x.fav))}" aria-label="Favourite: ${esc(x.title)}">${icon('star')}</button>
    <div class="grow"><b>${esc(x.title)}</b><small class="muted block">${esc(meta.join(' · '))}</small>
      ${x.notes ? `<small class="muted block">${esc(x.notes)}</small>` : ''}</div>
    ${x.archived ? '' : `<button class="btn small primary" data-act="lib-plan" data-id="${esc(x.id)}">Plan it</button>`}
    <button class="icon-btn" data-act="lib-edit" data-id="${esc(x.id)}" aria-label="Edit ${esc(x.title)}">${icon('edit')}</button>
    <button class="btn small" data-act="lib-dup" data-id="${esc(x.id)}">Duplicate</button>
    <button class="btn small" data-act="lib-archive" data-id="${esc(x.id)}">${x.archived ? 'Restore' : 'Archive'}</button>
    <button class="icon-btn" data-act="lib-del" data-id="${esc(x.id)}" aria-label="Delete ${esc(x.title)}">${icon('x')}</button>
  </div>`;
}

export function render(el) {
  const all = store.state.library;
  const list = searchLibrary(ui.query, { archived: ui.archived, type: ui.type });
  const used = [...new Set(all.map((x) => x.type))];
  const archivedCount = all.filter((x) => x.archived).length;
  el.innerHTML = `<div class="card s12">
    <div class="spread"><div><h3>Task library</h3>
      <p class="muted small">Your usual tasks, ready to drop into any day. Picking one fills in the task form, and you can change
      anything for that day without touching the library. Nothing here is scheduled automatically.</p></div>
      <button class="btn primary" data-act="lib-new">${icon('plus')} New library task</button></div>
    <div class="form2 mt">
      <label class="lbl">Search<input class="field" type="search" data-lib-page-search value="${esc(ui.query)}" placeholder="Lecture, gym, Excel..."></label>
      ${field({ label: 'Category', name: 'libType', type: 'select', value: ui.type, choices: [['', 'All categories'], ...used.map((t) => [t, t])], attrs: 'data-change="lib-type"' })}
    </div>
    <div class="chips mt" role="group" aria-label="Show">
      <button class="pickchip${ui.archived ? '' : ' on'}" data-act="lib-show" data-k="active" aria-pressed="${esc(!ui.archived)}">Active</button>
      <button class="pickchip${ui.archived ? ' on' : ''}" data-act="lib-show" data-k="archived" aria-pressed="${esc(ui.archived)}">Archived (${archivedCount})</button>
    </div>
    <div class="list mt" id="libList">${list.length ? list.map(itemRow).join('')
      : empty(all.length ? 'Nothing matches. Clear the search or pick another category.'
        : 'Start with the tasks you do most: a PW lecture, revising notes, question bank practice, gym, a walk, B.Com revision, Excel practice.')}</div>
  </div>`;
}

function openLibraryForm(existing) {
  const x = { title: '', type: 'Study', paper: '', priority: 'medium', duration: '', notes: '', ...existing };
  const papers = [['', 'No paper'], ...store.state.papers.map((p) => [p.id, `${p.short} - ${p.name}`])];
  const body = `${field({ label: 'Task', name: 'title', value: x.title, required: true, placeholder: 'e.g. PW lecture' })}
    <div class="form2">
      ${field({ label: 'Category', name: 'type', type: 'select', value: x.type, choices: typeChoices(x.type) })}
      ${field({ label: 'Default paper / subject', name: 'paper', type: 'select', value: x.paper, choices: papers })}
      ${field({ label: 'Default priority', name: 'priority', type: 'select', value: x.priority, choices: PRIORITIES })}
      ${field({ label: 'Default duration (minutes)', name: 'duration', type: 'number', value: x.duration || '', attrs: 'min="0" max="720"' })}
    </div>
    ${field({ label: 'Notes', name: 'notes', type: 'textarea', value: x.notes, attrs: 'rows="2"' })}
    <p class="muted small">No time on purpose: you pick the time each day you plan it.</p>`;
  openModal(existing ? 'Edit library task' : 'New library task', body, (d) => {
    const clean = normaliseLibraryItem(d);
    if (!clean.title) return false;
    if (existing) updateLibraryItem(existing.id, clean);
    else addLibraryItem(clean);
    toast(existing ? 'Library task updated. Tasks already planned keep their own details.' : 'Saved to your library.');
  });
}

// Typing in the search box filters without re-rendering the page (keeps the keyboard open on iPhone).
document.addEventListener('input', (e) => {
  if (!e.target.matches('[data-lib-page-search]')) return;
  ui.query = e.target.value;
  const box = document.getElementById('libList');
  const list = searchLibrary(ui.query, { archived: ui.archived, type: ui.type });
  if (box) box.innerHTML = list.length ? list.map(itemRow).join('') : empty('Nothing matches. Clear the search or pick another category.');
});

onChange('lib-type', (el) => { ui.type = el.value; render(document.getElementById('page-library')); });
onAction('lib-show', (el) => { ui.archived = el.dataset.k === 'archived'; render(document.getElementById('page-library')); });
onAction('lib-new', () => openLibraryForm());
onAction('lib-edit', (el) => openLibraryForm(findItem(el.dataset.id)));
onAction('lib-dup', (el) => { duplicateLibraryItem(el.dataset.id); toast('Duplicated. Edit the copy to make it different.'); });
onAction('lib-fav', (el) => updateLibraryItem(el.dataset.id, { fav: !findItem(el.dataset.id)?.fav }));
onAction('lib-archive', (el) => {
  const x = findItem(el.dataset.id);
  updateLibraryItem(el.dataset.id, { archived: !x?.archived });
  toast(x?.archived ? 'Back in your library.' : 'Archived. It is hidden from the picker; find it under Archived.');
});
onAction('lib-del', (el) => moveToTrash('library', el.dataset.id));
onAction('lib-plan', (el) => {
  const x = findItem(el.dataset.id);
  if (x) openTaskForm(prefillFrom(x));
});
