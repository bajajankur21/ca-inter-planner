// Trash: deleted things wait here for 30 days before they are gone for good, and every delete shows an Undo toast.
// Bulk changes and imports use undoable() instead: one snapshot, one tap to put everything back.
import { store } from './store.js';
import { toast, undoToast, uid } from './util.js';

export const KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Where each kind of thing lives. `from` names the parent (the paper of a chapter, the B.Com subject...). */
const KINDS = {
  task: { name: 'Task', list: (s) => s.tasks, label: (x) => x.title },
  library: { name: 'Library task', list: (s) => s.library, label: (x) => x.title },
  chapter: { name: 'Chapter', list: (s, from) => s.papers.find((p) => p.id === from)?.chapters, label: (x) => x.name },
  doubt: { name: 'Doubt', list: (s) => s.doubts, label: (x) => x.text },
  mistake: { name: 'Mistake', list: (s) => s.mistakes, label: (x) => x.text },
  mock: { name: 'Mock / paper', list: (s) => s.mocks, label: (x) => x.title },
  bcom: { name: 'B.Com subject', list: (s) => s.bcom.subjects, label: (x) => x.name },
  habit: { name: 'Habit', list: (s) => s.habits, label: (x) => x.name },
};
export const kindName = (kind) => KINDS[kind]?.name ?? kind;
export const entryLabel = (e) => String(KINDS[e.kind]?.label(e.item) ?? '').slice(0, 80);

/** Move one item to the trash and offer Undo. Returns false when it was not found. */
export function moveToTrash(kind, id, from = '') {
  const spec = KINDS[kind];
  const found = spec?.list(store.state, from)?.find((x) => x.id === id);
  if (!found) return false;
  const entry = { id: uid(), kind, from, item: structuredClone(found), deletedAt: Date.now() };
  store.update((s) => {
    const list = spec.list(s, from);
    list.splice(list.findIndex((x) => x.id === id), 1);
    s.trash.push(entry);
  });
  undoToast(`Deleted "${entryLabel(entry)}". It stays in the trash for ${KEEP_DAYS} days.`, () => restoreFromTrash(entry.id));
  return true;
}

export function restoreFromTrash(entryId) {
  const entry = store.state.trash.find((e) => e.id === entryId);
  if (!entry) return;
  const list = KINDS[entry.kind]?.list(store.state, entry.from);
  if (!list) return toast(`Could not put it back: its ${entry.kind === 'chapter' ? 'paper' : 'parent'} no longer exists.`);
  store.update((s) => {
    KINDS[entry.kind].list(s, entry.from).push(entry.item);
    s.trash = s.trash.filter((e) => e.id !== entryId);
  });
  toast(`"${entryLabel(entry)}" is back.`);
}

export const deleteForever = (entryId) => store.update((s) => { s.trash = s.trash.filter((e) => e.id !== entryId); });

/** Called at start-up. Saves only when something actually expired, so opening the app does not push a sync. */
export function purgeExpired(now = Date.now()) {
  const cutoff = now - KEEP_DAYS * DAY_MS;
  if (store.state.trash.some((e) => e.deletedAt < cutoff)) store.update((s) => { s.trash = s.trash.filter((e) => e.deletedAt >= cutoff); }, { silent: true });
}

/** Run a bulk change (carry forward, import, restart plan...) with a one-tap Undo of the whole thing. */
export function undoable(message, mutate) {
  const before = store.snapshot();
  store.update(mutate);
  undoToast(message, () => {
    store.restore(before);
    toast('Undone. Everything is back as it was.');
  });
}
