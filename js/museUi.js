// Share with Muse, the screens: the share dialog, the import review, and the dashboard Muse card.
// It is a copy/paste workflow on purpose: nothing here talks to Muse, so nothing private leaves unless she pastes it.
// What gets shared is decided in muse.js; what comes back is read by museImport.js. This file only draws and wires.
import { store } from './store.js';
import {
  esc, field, options, openModal, onAction, onChange, toast, undoToast, icon, fmtTime, todayKey, addDays, uid, copyText, downloadFile, plural,
} from './util.js';
import { CATEGORIES, SCOPES, collect, formatText, formatJson, normaliseSelection } from './muse.js';
import { parseMusePlan } from './museImport.js';
import { nextTaskOf } from './today.js';
import { dayInfoFor, revisionBuckets } from './stats.js';
import { normaliseTask, setDone, openReschedule } from './tasks.js';
import { undoable } from './trash.js';

const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

/** A "Share with Muse" button for any page. `preset` picks the starting scope; `from`/`to` open a custom date range instead. */
export const shareButton = (preset = '', { from = '', to = from, label = 'Share with Muse' } = {}) =>
  `<button class="btn" data-act="muse-share" data-preset="${esc(preset)}" data-from="${esc(from)}" data-to="${esc(to)}">${icon('send')} ${esc(label)}</button>`;

// ---------- share dialog ----------
const selectionFromForm = (form, previous) => {
  const fd = new FormData(form);
  const cats = { ...previous };
  for (const [k] of CATEGORIES) {
    const box = form.elements[`cat-${k}`];
    if (box && !box.disabled) cats[k] = box.checked;     // a greyed-out box keeps whatever she chose before
  }
  return { scope: fd.get('scope'), from: fd.get('from') || '', to: fd.get('to') || '', cats };
};
const currentSelection = (form) => normaliseSelection(selectionFromForm(form, store.state.muse.share?.cats), todayKey());

function refreshShare(form) {
  const raw = selectionFromForm(form, store.state.muse.share?.cats);
  const sel = normaliseSelection(raw, todayKey());
  form.querySelector('#museRange').hidden = sel.scope !== 'custom';
  for (const [k] of CATEGORIES) {
    const box = form.elements[`cat-${k}`];
    box.disabled = !sel.allowed(k);
    if (sel.cats[k] && !box.checked && !box.disabled) box.checked = true;       // the scope switched it on
    box.closest('label').classList.toggle('dim', box.disabled);
  }
  form.querySelector('#musePreview').value = formatText(collect(store.state, sel));
  store.update((s) => { s.muse.share = { preset: raw.scope, from: raw.from, to: raw.to, cats: raw.cats }; }, { silent: true });
}

/** Open the share dialog. A `from`/`to` range opens it as a custom date range. */
export function openShare({ preset = '', from = '', to = from } = {}) {
  const saved = store.state.muse.share;
  const today = todayKey();
  const sel = normaliseSelection(from ? { scope: 'custom', from, to, cats: saved?.cats } : { scope: preset || saved?.preset, from: saved?.from, to: saved?.to, cats: saved?.cats }, today);
  const body = `<p class="muted small">Pick what to share. The preview is exactly what will be copied; nothing is sent anywhere. Mood, sleep, meals, notes, goals and habits stay private unless you tick them.</p>
    ${field({ label: 'What to share', name: 'scope', type: 'select', value: sel.scope, choices: Object.entries(SCOPES).map(([k, v]) => [k, v.label]), attrs: 'data-change="muse-opt"' })}
    <div class="form2" id="museRange" ${sel.scope === 'custom' ? '' : 'hidden'}>${field({ label: 'From', name: 'from', type: 'date', value: sel.from, attrs: 'data-change="muse-opt"' })}${field({ label: 'To', name: 'to', type: 'date', value: sel.to, attrs: 'data-change="muse-opt"' })}</div>
    <fieldset class="muse-cats"><legend>Include</legend>${CATEGORIES.map(([k, label]) => field({ label, name: `cat-${k}`, type: 'checkbox', value: sel.cats[k], attrs: 'data-change="muse-opt"' })).join('')}</fieldset>
    <label class="lbl">Preview<textarea class="field" id="musePreview" readonly rows="8" aria-label="Preview of what will be shared"></textarea></label>`;
  const extra = `${navigator.share ? '<button type="button" class="btn" data-act="muse-do" data-k="share">Share...</button>' : ''}
    <button type="button" class="btn" data-act="muse-do" data-k="txt">Download .txt</button>
    <button type="button" class="btn" data-act="muse-do" data-k="json">Copy JSON</button>
    <button type="button" class="btn" data-act="muse-do" data-k="jsonfile">Download JSON</button>`;
  openModal('Share with Muse', body, () => { doShare('copy', document.getElementById('modalForm')); return false; }, { submitLabel: 'Copy text', extra });
  refreshShare(document.getElementById('modalForm'));
}

async function doShare(kind, form) {
  const data = collect(store.state, currentSelection(form));
  const text = formatText(data);
  if (kind === 'copy') return toast((await copyText(text)) ? 'Copied. Paste it into your chat with Muse.' : 'Could not copy. Select the preview text and copy it by hand.');
  if (kind === 'json') return toast((await copyText(formatJson(data))) ? 'JSON copied.' : 'Could not copy the JSON.');
  if (kind === 'txt') return downloadFile(text, `ca-atelier-muse-${todayKey()}.txt`, 'text/plain');
  if (kind === 'jsonfile') return downloadFile(formatJson(data), `ca-atelier-muse-${todayKey()}.json`, 'application/json');
  if (kind === 'share') {
    try { await navigator.share({ title: 'CA Atelier for Muse', text }); } catch { /* she closed the share sheet */ }
  }
  return undefined;
}

onAction('muse-share', (el) => openShare({ preset: el.dataset.preset, from: el.dataset.from, to: el.dataset.to }));
onChange('muse-opt', (el) => refreshShare(el.closest('form')));
onAction('muse-do', (el) => doShare(el.dataset.k, el.closest('form')));

// ---------- import a Muse plan ----------
const PRIORITY_CHOICES = [['highest', 'Highest'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']];

/** Why a draft should not be added without a second look: '' = fine. */
function concern(item, today) {
  if (item.date < today) return 'That date has passed.';
  if (dayInfoFor(item.date).studyOff) return `${dayInfoFor(item.date).label}. Tick it if you still want it.`;
  const dup = store.state.tasks.some((t) => t.date === item.date && t.title.trim().toLowerCase() === item.title.toLowerCase());
  return dup ? 'Already in your plan.' : '';
}

function reviewRow(item, i, today) {
  const why = concern(item, today);
  return `<div class="muse-row${why ? ' warn' : ''}">
    <label class="check"><input type="checkbox" name="use-${i}" ${why ? '' : 'checked'} aria-label="Add: ${esc(item.title)}"> Add</label>
    <input class="field" name="title-${i}" value="${esc(item.title)}" aria-label="Task title">
    <div class="form2"><input class="field" type="date" name="date-${i}" value="${esc(item.date)}" aria-label="Date"><select class="field" name="priority-${i}" aria-label="Priority">${options(PRIORITY_CHOICES, item.priority)}</select></div>
    <div class="form2"><input class="field" type="time" name="from-${i}" value="${esc(item.from)}" aria-label="Start time"><input class="field" type="time" name="to-${i}" value="${esc(item.to)}" aria-label="End time"></div>
    <input type="hidden" name="paper-${i}" value="${esc(item.paper)}"><input type="hidden" name="top3-${i}" value="${item.top3 ? '1' : ''}"><input type="hidden" name="notes-${i}" value="${esc(item.notes)}">
    ${why ? `<small class="muted">${esc(why)}</small>` : ''}</div>`;
}

export function openImport() {
  const tomorrow = addDays(todayKey(), 1);
  const body = `<p class="muted small">Paste Muse's plan: a list like "10:00-11:30 AS 2 questions", or JSON. You will review every item before anything is added. Nothing is replaced.</p>
    ${field({ label: 'Muse plan', name: 'plan', type: 'textarea', required: true, attrs: 'rows="9" placeholder="Friday 4 Dec&#10;- 9:00-10:30 AS 2 questions [P1] [high]&#10;- 11:00-12:00 Revision 2 of AS 13"' })}
    ${field({ label: 'Date for items that do not say one', name: 'defaultDate', type: 'date', value: tomorrow })}`;
  openModal('Import Muse plan', body, (d) => {
    const today = todayKey();
    const { items, skipped, truncated } = parseMusePlan(d.plan, { today, defaultDate: d.defaultDate || tomorrow, papers: store.state.papers });
    if (!items.length) { toast('I could not find any tasks in that text. Try a list with times, or ask Muse for JSON.'); return false; }
    openReview(items, today, skipped, truncated);
    return false;
  }, { submitLabel: 'Review' });
}

function openReview(items, today, skipped, truncated) {
  const notes = [skipped && `${plural(skipped, 'line')} skipped (not tasks).`, truncated && 'Only the first 100 items are shown.'].filter(Boolean).join(' ');
  openModal(`Review ${plural(items.length, 'item')}`, `<p class="muted small">Tick what you want, fix anything, then add. ${esc(notes)}</p><div class="muse-rows">${items.map((it, i) => reviewRow(it, i, today)).join('')}</div>`, (d) => {
    const chosen = items.map((_, i) => i).filter((i) => d[`use-${i}`] && String(d[`title-${i}`]).trim()).map((i) => ({
      id: uid(), done: false,
      ...normaliseTask({ title: d[`title-${i}`], date: d[`date-${i}`], from: d[`from-${i}`], to: d[`to-${i}`], priority: d[`priority-${i}`], paper: d[`paper-${i}`], top3: d[`top3-${i}`], notes: d[`notes-${i}`] }),
    }));
    if (!chosen.length) { toast('Nothing ticked, so nothing was added.'); return false; }
    undoable(`Added ${plural(chosen.length, 'task')} from Muse`, (s) => { s.tasks.push(...chosen); });
    return undefined;
  }, { submitLabel: 'Add ticked items' });
}

// ---------- Muse's note + dashboard card ----------
onAction('muse-import', () => openImport());
onAction('muse-note', () => {
  const { muse } = store.state;
  openModal("Muse's note for today", field({ label: 'Paste the note (leave empty to clear it)', name: 'note', type: 'textarea', value: muse.noteDate === todayKey() ? muse.note : '', attrs: 'rows="6"' }), (d) => {
    store.update((s) => { s.muse.note = d.note.trim(); s.muse.noteDate = d.note.trim() ? todayKey() : ''; });
    toast(d.note.trim() ? 'Note saved on your dashboard.' : 'Note cleared.');
  });
});
onAction('muse-done', (el) => { setDone(el.dataset.id, true); undoToast('Done. Nice one.', () => setDone(el.dataset.id, false)); });
onAction('muse-resched', (el) => openReschedule(el.dataset.id));
onAction('muse-stuck', (el) => {
  const task = store.state.tasks.find((t) => t.id === el.dataset.id);
  openModal("I'm stuck", field({ label: 'What is making it hard? (optional)', name: 'why', type: 'textarea', attrs: 'rows="3"' }), async (d) => {
    const today = todayKey();
    const owed = revisionBuckets(today);
    const open = store.state.tasks.filter((t) => t.date === today && !t.done && !t.event).length;
    const msg = [
      `I'm stuck${task ? ` on "${task.title}"${task.from ? ` (${fmtTime(task.from)})` : ''}` : ''}.`,
      d.why.trim() && `What is hard: ${d.why.trim()}`,
      `Today is: ${dayInfoFor(today).label}. ${plural(open, 'task')} left today and ${plural(owed.today.length + owed.waiting.length, 'revision')} waiting.`,
      'Can you help me restart with one small step?',
    ].filter(Boolean).join('\n');
    toast((await copyText(msg)) ? 'Copied. Paste it to Muse.' : 'Could not copy the message.');
  }, { submitLabel: 'Copy message for Muse' });
});

/** The dashboard "Muse" card: her note, the next check-in, and one-tap actions. */
export function museCard() {
  const { muse } = store.state;
  const today = todayKey();
  const note = muse.noteDate === today ? muse.note : '';
  const next = nextTaskOf(store.state.tasks, today, nowMinutes());
  const owed = revisionBuckets(today);
  const waiting = owed.today.length + owed.waiting.length;
  const nextLine = next
    ? `Next check-in: <b>${esc(next.task.title)}</b>${next.task.from ? ` at ${esc(fmtTime(next.task.from))}` : ''}`
    : "Nothing else on today's list.";
  const id = next ? esc(next.task.id) : '';
  return `<div class="card s12 muse-card"><div class="spread"><h3>Muse</h3><button class="btn small" data-act="muse-note">${note ? 'Update note' : "Paste Muse's note"}</button></div>
    ${note ? `<blockquote class="muse-note">${esc(note)}</blockquote>` : '<p class="muted">No note from Muse today. Share your plan, then paste her reply here.</p>'}
    <p class="small">${nextLine}${waiting ? ` · ${esc(plural(waiting, 'revision'))} waiting for you` : ''}</p>
    <div class="row">
      ${next ? `<button class="btn" data-act="muse-done" data-id="${id}">Done</button>` : ''}
      <button class="btn" data-act="muse-stuck" data-id="${id}">Stuck</button>
      ${next ? `<button class="btn" data-act="muse-resched" data-id="${id}">Reschedule</button>` : ''}
      ${shareButton('today')}
      <button class="btn" data-act="muse-import">${icon('plus')} Import plan</button>
    </div></div>`;
}
