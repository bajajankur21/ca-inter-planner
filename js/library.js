// Task library: tasks she types once (a PW lecture, gym, protein shake...) and reuses on any day.
// Picking one only PRE-FILLS the task form: the saved task is a copy, so editing it never touches the library item.
// Library items never carry a time: they are never scheduled automatically.
import { store } from './store.js';
import { esc, icon, uid, toast } from './util.js';
import { timeAfter } from './schedule.js';

const RECENT_SHOWN = 5;
const PICKER_SHOWN = 8;

/** Defaults a library item can carry. Everything else on a task is chosen per day. */
export function normaliseLibraryItem(f) {
  const duration = Math.max(0, Math.round(Number(f.duration) || 0));
  return {
    title: String(f.title || '').trim(), type: f.type || 'Study', paper: f.paper || '',
    priority: ['highest', 'high', 'medium', 'low'].includes(f.priority) ? f.priority : 'medium',
    duration, notes: String(f.notes || ''),
  };
}

export const activeItems = () => store.state.library.filter((x) => !x.archived);
const byTitle = (a, b) => a.title.localeCompare(b.title);
export const findItem = (id) => store.state.library.find((x) => x.id === id);

/** Search by title, category or notes; favourites first, then most used. */
export function searchLibrary(query = '', { archived = false, type = '' } = {}) {
  const q = query.trim().toLowerCase();
  return store.state.library
    .filter((x) => Boolean(x.archived) === archived && (!type || x.type === type))
    .filter((x) => !q || `${x.title} ${x.type} ${x.notes}`.toLowerCase().includes(q))
    .sort((a, b) => Number(Boolean(b.fav)) - Number(Boolean(a.fav)) || (b.uses || 0) - (a.uses || 0) || byTitle(a, b));
}
export const recentItems = () => activeItems().filter((x) => x.lastUsed).sort((a, b) => b.lastUsed - a.lastUsed).slice(0, RECENT_SHOWN);

export function addLibraryItem(fields) {
  const item = { id: uid(), fav: false, archived: false, uses: 0, lastUsed: 0, ...normaliseLibraryItem(fields) };
  if (item.title) store.update((s) => s.library.push(item));
  return item;
}
export const updateLibraryItem = (id, patch) => store.update((s) => { const x = s.library.find((i) => i.id === id); if (x) Object.assign(x, patch); });
export function duplicateLibraryItem(id) {
  const x = findItem(id);
  if (x) addLibraryItem({ ...x, title: `${x.title} (copy)` });
}
export const markUsed = (id) => updateLibraryItem(id, { lastUsed: Date.now(), uses: (findItem(id)?.uses || 0) + 1 });

/** The fields a picked item pre-fills in the task form. */
export const prefillFrom = (x) => ({ title: x.title, type: x.type, paper: x.paper, priority: x.priority, duration: x.duration || '', notes: x.notes, libId: x.id });

// ---------- picker inside the task form ----------
const pickBtn = (x) => `<button type="button" class="pickchip lib-pick${x.fav ? ' fav' : ''}" data-act="lib-pick" data-id="${esc(x.id)}">
  ${x.fav ? icon('star') : ''}<span>${esc(x.title)}</span>${x.duration ? `<small>${esc(x.duration)}m</small>` : ''}</button>`;

export function pickerList(query = '') {
  const list = query ? searchLibrary(query) : [...new Map([...recentItems(), ...searchLibrary()].map((x) => [x.id, x])).values()];
  if (!store.state.library.length) return '<p class="muted small">Your task library is empty. Tick "Save to my task library" below to start it, or open Task library.</p>';
  return list.length ? list.slice(0, PICKER_SHOWN).map(pickBtn).join('') : '<p class="muted small">No library task matches. Type the task yourself below.</p>';
}

/** Shown at the top of the "New task" form. */
export const pickerHtml = () => `<div class="lib-picker">
  <div class="spread"><b class="small">From your task library</b><a class="small" href="#library">Edit library</a></div>
  <input class="field" type="search" data-lib-search placeholder="Search your library..." aria-label="Search your task library">
  <div class="chips" id="libPickList">${pickerList()}</div>
</div>`;

// Live search (the action registry only handles click and change, so input is wired here).
document.addEventListener('input', (e) => {
  if (!e.target.matches('[data-lib-search]')) return;
  const box = document.getElementById('libPickList');
  if (box) box.innerHTML = pickerList(e.target.value);
});

/** Fill the open task form from a library item; every field stays editable. */
export function fillForm(form, id) {
  const x = findItem(id);
  if (!x || !form) return;
  const values = prefillFrom(x);
  Object.entries(values).forEach(([name, value]) => {
    const input = form.elements[name];
    if (input) input.value = value ?? '';
  });
  // A start time is already chosen (e.g. she tapped a slot): the item's duration sets the end.
  if (x.duration && form.elements.from?.value && form.elements.to) form.elements.to.value = timeAfter(form.elements.from.value, x.duration);
  form.dataset.libId = x.id;
  form.elements.title?.focus();
  toast(`"${x.title}" filled in. Change anything for this day, the library stays as it is.`);
}
